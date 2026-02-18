const { sequelize } = require("../config/database");

// Import models
const User = require("./User");
const Order = require("./Order");
const Price = require("./Price");
const Extension = require("./Extension");
const VIPConfig = require("./VIPConfig");
const SystemSetting = require("./SystemSetting");
const TradingFlag = require("./TradingFlag");
const Notification = require("./Notification");
const OTPCode = require("./OTPCode");

// Define models object
const models = {
  User,
  Order,
  Price,
  Extension,
  VIPConfig,
  SystemSetting,
  TradingFlag,
  Notification,
  OTPCode,
};

// Setup associations
Object.keys(models).forEach((modelName) => {
  if (models[modelName].associate) {
    models[modelName].associate(models);
  }
});

// Export models and sequelize
module.exports = {
  sequelize,
  ...models,
};
