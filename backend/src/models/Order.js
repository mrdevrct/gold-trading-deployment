const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");
const {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PRODUCT_TYPES,
} = require("../config/constants");

const Order = sequelize.define(
  "Order",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    order_number: {
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true,
      validate: {
        is: /^ORD-\d{13}-\d{3}$/,
      },
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "users",
        key: "id",
      },
    },
    product_type: {
      type: DataTypes.ENUM(...Object.values(PRODUCT_TYPES)),
      allowNull: false,
    },
    amount: {
      type: DataTypes.DECIMAL(12, 6),
      allowNull: false,
      validate: {
        min: 0.000001,
        max: 1000,
      },
      get() {
        const rawValue = this.getDataValue("amount");
        return rawValue === null ? null : Number(rawValue);
      },
    },
    price_snapshot: {
      type: DataTypes.BIGINT,
      allowNull: false,
      comment: "Price at the time of order",
    },
    base_price: {
      type: DataTypes.BIGINT,
      allowNull: false,
      comment: "Base price without fees",
    },
    system_fee: {
      type: DataTypes.BIGINT,
      allowNull: false,
      defaultValue: 0,
    },
    user_fee: {
      type: DataTypes.BIGINT,
      allowNull: false,
      defaultValue: 0,
    },
    vip_discount: {
      type: DataTypes.BIGINT,
      allowNull: false,
      defaultValue: 0,
    },
    total_price: {
      type: DataTypes.BIGINT,
      allowNull: false,
      comment: "Final price including all fees and discounts",
    },
    website: {
      type: DataTypes.STRING(100),
      allowNull: true,
      comment: "Website where order was executed",
    },
    status: {
      type: DataTypes.ENUM(...Object.values(ORDER_STATUS)),
      allowNull: false,
      defaultValue: ORDER_STATUS.PENDING,
    },
    payment_status: {
      type: DataTypes.ENUM(...Object.values(PAYMENT_STATUS)),
      allowNull: false,
      defaultValue: PAYMENT_STATUS.PENDING,
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: "Status message or error details",
    },
    result: {
      type: DataTypes.JSONB,
      allowNull: true,
      comment: "Order execution result from extension",
    },
    processed_by_extension: {
      type: DataTypes.STRING(100),
      allowNull: true,
      comment: "Extension ID that processed this order",
    },
    processing_started_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    completed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    failed_at: {
      type: DataTypes.DATE,
      allowNull: true,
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
    tableName: "orders",
    timestamps: true,
    underscored: true,
    indexes: [
      {
        fields: ["user_id"],
      },
      {
        fields: ["order_number"],
        unique: true,
      },
      {
        fields: ["status"],
      },
      {
        fields: ["created_at"],
      },
      {
        fields: ["user_id", "status"],
      },
    ],
  }
);

// Instance methods
Order.prototype.isPending = function () {
  return this.status === ORDER_STATUS.PENDING;
};

Order.prototype.isProcessing = function () {
  return this.status === ORDER_STATUS.PROCESSING;
};

Order.prototype.isCompleted = function () {
  return this.status === ORDER_STATUS.COMPLETED;
};

Order.prototype.isFailed = function () {
  return this.status === ORDER_STATUS.FAILED;
};

Order.prototype.isCancelled = function () {
  return this.status === ORDER_STATUS.CANCELLED;
};

Order.prototype.canBeCancelled = function () {
  return this.status === ORDER_STATUS.PENDING;
};

// Associations
Order.associate = (models) => {
  Order.belongsTo(models.User, {
    foreignKey: "user_id",
    as: "user",
  });
};

module.exports = Order;
