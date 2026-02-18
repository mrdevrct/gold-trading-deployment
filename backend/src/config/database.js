const { Sequelize } = require("sequelize");
const logger = require("../utils/logger");

/**
 * Helper function to determine if we're in local/development environment
 * @returns {boolean} true if local/development, false if hosted
 */
const isLocalEnvironment = () => {
  const appEnv = (process.env.APP_ENV || "local").trim().toLowerCase();
  return appEnv === "local" || appEnv === "development";
};

/**
 * Get database configuration based on APP_ENV
 * @returns {object} Database configuration object
 */
const getDatabaseConfig = () => {
  const isLocal = isLocalEnvironment();
  // SSL is opt-in via env to avoid failing against servers that don't support SSL.
  const useSsl = isLocal
    ? process.env.DB_SSL === "true"
    : process.env.HOST_DB_SSL === "true";

  return {
    database: isLocal
      ? process.env.DB_NAME || "gold_trading"
      : process.env.HOST_DB_NAME || "goldtrading",
    username: isLocal
      ? process.env.DB_USER || "postgres"
      : process.env.HOST_DB_USER || "user",
    password: isLocal
      ? process.env.DB_PASSWORD || "postgres"
      : process.env.HOST_DB_PASSWORD,
    host: isLocal
      ? process.env.DB_HOST || "localhost"
      : process.env.HOST_DB_HOST || "gold-trading-postgres.apps.teh2.abrhapaas.com",
    port: isLocal
      ? parseInt(process.env.DB_PORT) || 5432
      : parseInt(process.env.HOST_DB_PORT) || 5432,
    ssl: useSsl,
  };
};

const dbConfig = getDatabaseConfig();

const sequelize = new Sequelize(
  dbConfig.database,
  dbConfig.username,
  dbConfig.password,
  {
    host: dbConfig.host,
    port: dbConfig.port,
    dialect: "postgres",
    logging: (msg) => logger.debug(msg),
    pool: {
      max: parseInt(process.env.DB_POOL_MAX) || 20,
      min: parseInt(process.env.DB_POOL_MIN) || 5,
      acquire: 30000,
      idle: 10000,
    },
    dialectOptions: {
      statement_timeout: 30000,
      idle_in_transaction_session_timeout: 30000,
      ...(dbConfig.ssl && {
        ssl: {
          require: true,
          rejectUnauthorized: false,
        },
      }),
    },
    define: {
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  }
);

// Test database connection
const testConnection = async () => {
  try {
    await sequelize.authenticate();
    logger.info("✅ Database connection established successfully");
    return true;
  } catch (error) {
    logger.error("❌ Unable to connect to the database:", error);
    return false;
  }
};

// Sync models with database
const syncDatabase = async (force = false) => {
  const allowAlter = process.env.DB_SYNC_ALTER !== "false" && !force;

  try {
    await sequelize.sync({ force, alter: allowAlter });
    logger.info(
      `✅ Database synchronized ${force ? "(forced)" : allowAlter ? "(altered)" : "(create-only)"}`
    );
  } catch (error) {
    logger.error("❌ Database sync failed:", error);

    // If alter mode caused the failure, retry once without alter to avoid crashes
    if (allowAlter) {
      logger.warn("⏪ Retrying database sync without alter (fallback mode)");
      await sequelize.sync({ force: false, alter: false });
      logger.info("✅ Database synchronized in fallback mode (no alter)");
      return;
    }

    throw error;
  }
};

// Close database connection gracefully
const closeConnection = async () => {
  try {
    await sequelize.close();
    logger.info("✅ Database connection closed");
  } catch (error) {
    logger.error("❌ Error closing database connection:", error);
  }
};

module.exports = {
  sequelize,
  testConnection,
  syncDatabase,
  closeConnection,
};
