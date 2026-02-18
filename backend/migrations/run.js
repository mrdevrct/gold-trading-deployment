/* eslint-disable no-console */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { DataTypes } = require("sequelize");
const { sequelize } = require("../src/config/database");

async function ensureCoreTablesExist() {
  const queryInterface = sequelize.getQueryInterface();

  try {
    await queryInterface.describeTable("users");
    console.log("✅ Core tables already exist.");
    return;
  } catch (error) {
    const message = String(error?.message || "").toLowerCase();
    if (!message.includes('no description found for "users" table')) {
      throw error;
    }
  }

  console.log("ℹ️ users table does not exist yet, syncing base schema...");
  require("../src/models");
  await sequelize.sync({ force: false, alter: false });
  console.log("✅ Base schema synced.");
}

async function ensureOrdersAmountIsDecimal() {
  const queryInterface = sequelize.getQueryInterface();
  let table;
  try {
    table = await queryInterface.describeTable("orders");
  } catch (error) {
    const message = String(error?.message || "").toLowerCase();
    if (message.includes('no description found for "orders" table')) {
      console.log("ℹ️ orders table does not exist yet, skipping migration.");
      return;
    }
    throw error;
  }
  const amountColumn = table?.amount;

  if (!amountColumn) {
    console.log("⚠️ Column orders.amount not found, skipping migration.");
    return;
  }

  const rawType = String(amountColumn.type || "").toLowerCase();
  const isAlreadyDecimal = rawType.includes("numeric") || rawType.includes("decimal");

  if (isAlreadyDecimal) {
    console.log("✅ orders.amount is already DECIMAL/NUMERIC, no changes needed.");
    return;
  }

  await queryInterface.changeColumn("orders", "amount", {
    type: DataTypes.DECIMAL(12, 6),
    allowNull: false,
  });

  console.log("✅ Migrated orders.amount to DECIMAL(12,6).");
}

async function run() {
  try {
    await sequelize.authenticate();
    console.log("✅ Database connected");
    await ensureCoreTablesExist();
    await ensureOrdersAmountIsDecimal();
    console.log("✅ Migrations finished");
    process.exit(0);
  } catch (error) {
    console.error("❌ Migration failed:", error?.message || error);
    if (error?.parent) {
      console.error("   DB error:", error.parent?.message || error.parent);
    }
    process.exit(1);
  } finally {
    await sequelize.close().catch(() => {});
  }
}

run();
