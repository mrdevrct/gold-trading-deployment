const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");

const Extension = sequelize.define(
  "Extension",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    ext_id: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    name: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    version: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("active", "inactive", "suspended"),
      allowNull: false,
      defaultValue: "active",
    },
    is_allowed: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    last_seen_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    last_heartbeat_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    total_orders_processed: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    successful_orders: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    failed_orders: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    average_processing_time: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "Average processing time in seconds",
    },
    metadata: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: {},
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
    tableName: "extensions",
    timestamps: true,
    underscored: true,
    indexes: [
      {
        fields: ["ext_id"],
        unique: true,
      },
      {
        fields: ["status"],
      },
      {
        fields: ["is_allowed"],
      },
    ],
  }
);

// Instance methods
Extension.prototype.isActive = function () {
  return this.status === "active" && this.is_allowed;
};

Extension.prototype.updateLastSeen = async function () {
  this.last_seen_at = new Date();
  await this.save();
};

Extension.prototype.updateHeartbeat = async function () {
  this.last_heartbeat_at = new Date();
  await this.save();
};

Extension.prototype.incrementOrderStats = async function (success) {
  this.total_orders_processed += 1;
  if (success) {
    this.successful_orders += 1;
  } else {
    this.failed_orders += 1;
  }
  await this.save();
};

Extension.prototype.getSuccessRate = function () {
  if (this.total_orders_processed === 0) return 0;
  return (this.successful_orders / this.total_orders_processed) * 100;
};

// Class methods
Extension.findByExtId = async function (extId) {
  return await this.findOne({ where: { ext_id: extId } });
};

Extension.getActiveExtensions = async function () {
  return await this.findAll({
    where: {
      status: "active",
      is_allowed: true,
    },
  });
};

module.exports = Extension;
