const path = require("path");
const fs = require("fs");

const dotenvPath = (() => {
  const localPath = path.resolve(__dirname, "..", ".env.local");
  if (fs.existsSync(localPath)) return localPath;
  return path.resolve(__dirname, "..", ".env");
})();

require("dotenv").config({ path: dotenvPath });
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const cookieParser = require("cookie-parser");
const http = require("http");
const swaggerUi = require("swagger-ui-express");

// Import configurations
const { testConnection, syncDatabase } = require("./config/database");
const { buildCorsOptions, getAllowedOrigins } = require("./config/cors");
const {
  redisClient,
  redisPubClient,
  redisSubClient,
  redisBlockingClient,
} = require("./config/redis");
const { swaggerSpec, shouldEnableDocs } = require("./config/swagger");

// Import middlewares
const { errorHandler, notFoundHandler } = require("./middleware/errorHandler");
const { apiRateLimiter } = require("./middleware/rateLimiter");

// Import routes
const routes = require("./routes");
const { initializeWebSockets } = require("./routes/websocket");

// Import services
const orderQueue = require("./services/order/orderQueue");
const extensionManager = require("./services/extension/extensionManager");
const extensionMonitor = require("./services/extension/extensionMonitor");
const eventLoopMonitor = require("./utils/eventLoopMonitor");

// Import logger
const logger = require("./utils/logger");

class Application {
  constructor() {
    this.app = express();
    this.server = null;
    this.port = process.env.PORT || 8080;
    this.redisAvailable = false;
    this.databaseAvailable = false;
    this.isShuttingDown = false;
  }

  /**
   * Initialize middleware
   */
  initializeMiddleware() {
    // Security middleware
    this.app.use(
      helmet({
        contentSecurityPolicy: false,
        crossOriginEmbedderPolicy: false,
      })
    );

    // CORS configuration
    const allowedOrigins = getAllowedOrigins();
    logger.info(`🌍 CORS allowed origins: ${allowedOrigins.join(", ")}`);
    this.app.use(cors(buildCorsOptions()));

    // Compression
    this.app.use(compression());

    // Body parser
    this.app.use(express.json({ limit: "10mb" }));
    this.app.use(express.urlencoded({ extended: true, limit: "10mb" }));

    // Cookie parser
    this.app.use(cookieParser());

    // Request logging
    this.app.use((req, res, next) => {
      logger.logRequest(req);
      res.on("finish", () => {
        logger.logResponse(req, res);
      });
      next();
    });

    // Trust proxy (for rate limiting and IP detection)
    this.app.set("trust proxy", 1);

    logger.info("✅ Middleware initialized");
  }

  /**
   * Initialize routes
   */
  initializeRoutes() {
    // API routes
    this.app.use("/api", apiRateLimiter, routes);

    // Root route → redirect to a friendly HTML page
    this.app.get("/", (req, res) => {
      res.redirect("/welcome");
    });

    // Swagger docs (can be toggled with ENABLE_API_DOCS or NODE_ENV)
    if (shouldEnableDocs) {
      this.app.use(
        "/api-docs",
        swaggerUi.serve,
        swaggerUi.setup(swaggerSpec, { explorer: true })
      );
      this.app.get("/api-docs.json", (req, res) => res.json(swaggerSpec));
      logger.info("✅ Swagger UI enabled at /api-docs");
    } else {
      logger.info(
        "ℹ️ Swagger UI disabled (set ENABLE_API_DOCS=true to enable)"
      );
    }

    // Simple welcome page
    this.app.get("/welcome", (req, res) => {
      res.type("html").send(`<!doctype html>
<html lang="fa">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>خوش آمدید</title>
  <style>
    body { margin:0; display:flex; align-items:center; justify-content:center; height:100vh; font-family: sans-serif; background:#0e1117; color:#f7f8fa; }
    .card { padding:32px 40px; background:#151a23; border:1px solid #1f2530; border-radius:12px; box-shadow:0 14px 40px rgba(0,0,0,0.35); }
    h1 { margin:0; font-size:28px; letter-spacing:0.5px; }
    p { margin:10px 0 0 0; opacity:0.85; font-size:14px; text-align:center; }
  </style>
 </head>
 <body>
  <div class="card">
    <h1>Gold Trading Backend</h1>
    <p>Service is running.</p>
  </div>
 </body>
</html>`);
    });

    // 404 handler
    this.app.use(notFoundHandler);

    // Error handler
    this.app.use(errorHandler);

    logger.info("✅ Routes initialized");
  }

  /**
   * Initialize database
   */
  async initializeDatabase() {
    try {
      // Test connection
      const connected = await testConnection();

      if (!connected) {
        throw new Error("Database connection failed");
      }

      // Sync database (in development)
      if (process.env.NODE_ENV === "development") {
        await syncDatabase(false); // alter tables
      }

      this.databaseAvailable = true;
      logger.info("✅ Database initialized");
    } catch (error) {
      this.databaseAvailable = false;
      logger.error("Database initialization failed", {
        error: error.message,
      });
    }
  }

  /**
   * Initialize Redis
   */
  async initializeRedis() {
    try {
      logger.info("🔄 Initializing Redis connections...");

      // Wait for all Redis clients to be ready
      const redisPromises = [
        this.waitForRedisClient(redisClient, "Main Redis Client"),
        this.waitForRedisClient(redisPubClient, "Redis Pub Client"),
        this.waitForRedisClient(redisSubClient, "Redis Sub Client"),
        this.waitForRedisClient(redisBlockingClient, "Redis Blocking Client"),
      ];

      await Promise.all(redisPromises);

      // Test Redis connection with PING
      const pingResult = await redisClient.ping();

      if (pingResult !== "PONG") {
        throw new Error("Redis PING test failed");
      }

      this.redisAvailable = true;
      logger.info("✅ Redis initialized and all connections ready");
    } catch (error) {
      logger.error("Redis initialization failed", { error: error.message });

      logger.warn("⚠️ Running without Redis (cache disabled)");
      this.redisAvailable = false;
    }
  }

  /**
   * Wait for Redis client to be ready
   */
  waitForRedisClient(client, name) {
    if (!client) {
      logger.info(`ℹ️ ${name} skipped (disabled)`);
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`${name} connection timeout`));
      }, 10000); // 10 second timeout

      if (client.status === "ready") {
        clearTimeout(timeout);
        logger.info(`✅ ${name} is ready`);
        resolve();
      } else if (
        client.status === "connect" ||
        client.status === "connecting"
      ) {
        client.once("ready", () => {
          clearTimeout(timeout);
          logger.info(`✅ ${name} is ready`);
          resolve();
        });

        client.once("error", (err) => {
          clearTimeout(timeout);
          logger.error(`❌ ${name} error:`, err.message);
          reject(err);
        });
      } else {
        clearTimeout(timeout);
        reject(new Error(`${name} is in unexpected state: ${client.status}`));
      }
    });
  }

  /**
   * Initialize WebSocket servers
   */
  initializeWebSocketServers() {
    try {
      initializeWebSockets(this.server);
      logger.info("✅ WebSocket servers initialized");
    } catch (error) {
      logger.error("WebSocket initialization failed", {
        error: error.message,
      });
    }
  }

  /**
   * Initialize background services
   */
  initializeBackgroundServices() {
    try {
      // Start order queue processing
      if (this.redisAvailable) {
        orderQueue.startProcessing();
        logger.info("✅ Order queue processing started");
      } else {
        logger.warn("⚠️ Order queue disabled (Redis unavailable)");
      }

      // Start extension cleanup
      extensionManager.startCleanupInterval(60000); // Every 1 minute
      logger.info("✅ Extension cleanup started");

      // Start extension health monitor (برای هشدار/بستن خودکار بازار در نبود اکستنشن)
      extensionMonitor.start(60000); // هر ۶۰ ثانیه
      logger.info("✅ Extension monitor started");
      eventLoopMonitor.start();
      logger.info("✅ Event loop monitor started");

      logger.info("✅ Background services initialized");
    } catch (error) {
      logger.error("Background services initialization failed", {
        error: error.message,
      });
    }
  }

  /**
   * Start the server
   */
  async start() {
    try {
      logger.info("🚀 Starting Gold Trading Backend...");

      // Initialize middleware
      this.initializeMiddleware();

      // Initialize routes
      this.initializeRoutes();

      // Create HTTP server
      this.server = http.createServer(this.app);
      this.server.on("error", (error) => {
        logger.error("HTTP server error", {
          error: error.message,
          code: error.code,
        });
      });

      // Initialize WebSocket servers
      this.initializeWebSocketServers();

      // Start listening
      this.server.listen(this.port, () => {
        const host = process.env.HOST || "127.0.0.1";
        const url = `http://${host}:${this.port}`;
        console.log(`INFO  Server running on [${url}].`);
        console.log("");
        console.log("Press Ctrl+C to stop the server");
        logger.info(`Server started on ${url}`);
      });

      // Initialize dependencies in best-effort mode (do not block availability)
      await Promise.allSettled([
        this.initializeRedis(),
        this.initializeDatabase(),
      ]);

      // Initialize background services after dependency checks
      this.initializeBackgroundServices();

      // Handle graceful shutdown
      this.setupGracefulShutdown();
    } catch (error) {
      logger.error("Failed to start server", { error: error.message });
    }
  }

  /**
   * Setup graceful shutdown
   */
  setupGracefulShutdown() {
    const shutdown = async (signal) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;
      logger.info(`\n${signal} received. Starting graceful shutdown...`);

      try {
        // Stop accepting new connections
        if (this.server) {
          this.server.close(() => {
            logger.info("✅ HTTP server closed");
          });
        }

        // Stop background services
        if (this.redisAvailable) {
          orderQueue.stopProcessing();
          logger.info("✅ Order queue stopped");
        }

        extensionManager.stopCleanupInterval();
        logger.info("✅ Extension cleanup stopped");
        extensionMonitor.stop();
        logger.info("✅ Extension monitor stopped");
        eventLoopMonitor.stop();
        logger.info("✅ Event loop monitor stopped");

        // Close WebSocket connections
        const { closeAllWebSockets } = require("./routes/websocket");
        closeAllWebSockets();
        logger.info("✅ WebSocket connections closed");

        // Close database connection
        const { closeConnection } = require("./config/database");
        await closeConnection();
        logger.info("✅ Database connection closed");

        // Close Redis connections
        if (this.redisAvailable) {
          const { closeConnections } = require("./config/redis");
          await closeConnections();
          logger.info("✅ Redis connections closed");
        }

        logger.info("✅ Graceful shutdown completed");
        process.exit(0);
      } catch (error) {
        logger.error("Error during shutdown", { error: error.message });
        process.exit(1);
      }
    };

    // Listen for termination signals
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));

    // Handle uncaught errors
    process.on("uncaughtException", (error) => {
      logger.error("Uncaught Exception", { error: error.message, stack: error.stack });
    });

    process.on("unhandledRejection", (reason, promise) => {
      logger.error("Unhandled Rejection", {
        reason: reason instanceof Error ? reason.message : String(reason),
      });
    });
  }
}

if (require.main === module) {
  const application = new Application();
  application.start();
}

module.exports = { Application };
