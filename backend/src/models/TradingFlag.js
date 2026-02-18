const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");
const { PRODUCT_TYPES } = require("../config/constants");

const TradingFlag = sequelize.define(
  "TradingFlag",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    product_type: {
      type: DataTypes.ENUM(...Object.values(PRODUCT_TYPES)),
      allowNull: false,
    },
    is_enabled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      comment: "باز یا بسته بودن ترید این محصول (ادمین تنظیم می‌کند)",
    },
    reason: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    updated_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    tableName: "trading_flags",
    timestamps: true,
    underscored: true,
    indexes: [
      {
        unique: true,
        fields: ["product_type"],
      },
    ],
  }
);

module.exports = TradingFlag;
