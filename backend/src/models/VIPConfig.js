const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");
const { VIP_TIERS } = require("../config/constants");

const VIPConfig = sequelize.define(
  "VIPConfig",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    tier: {
      type: DataTypes.ENUM(...Object.values(VIP_TIERS)),
      allowNull: false,
    },
    min_volume: {
      type: DataTypes.BIGINT,
      allowNull: false,
      validate: {
        min: 0,
      },
      comment: "Minimum transaction volume in Tomans",
    },
    min_transactions: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: {
        min: 0,
      },
      comment: "Minimum number of completed transactions",
    },
    discount: {
      type: DataTypes.DECIMAL(5, 4),
      allowNull: false,
      validate: {
        min: 0,
        max: 1,
      },
      comment: "Discount percentage (0.01 = 1%)",
    },
    benefits: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: {},
      comment: "Additional VIP benefits",
    },
    is_active: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    tableName: "vip_configs",
    timestamps: true,
    underscored: true,
    indexes: [
      {
        fields: ["tier"],
        unique: true,
      },
      {
        fields: ["is_active"],
      },
    ],
  }
);

// Class methods
VIPConfig.getActiveConfigs = async function () {
  return await this.findAll({
    where: { is_active: true },
    order: [["min_volume", "ASC"]],
  });
};

VIPConfig.getTierConfig = async function (tier) {
  return await this.findOne({
    where: { tier, is_active: true },
  });
};

module.exports = VIPConfig;
