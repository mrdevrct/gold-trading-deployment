const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");
const { PRODUCT_TYPES, PRICE_SOURCES } = require("../config/constants");

const Price = sequelize.define(
  "Price",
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
    source: {
      type: DataTypes.ENUM(...Object.values(PRICE_SOURCES)),
      allowNull: false,
    },
    value: {
      type: DataTypes.BIGINT,
      allowNull: false,
      validate: {
        min: 0,
      },
    },
    is_best_price: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: "Whether this is the selected best price",
    },
    raw_data: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: "Original scraped data",
    },
    metadata: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: {},
    },
    scraped_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    tableName: "prices",
    timestamps: false,
    underscored: true,
    indexes: [
      {
        fields: ["product_type"],
      },
      {
        fields: ["source"],
      },
      {
        fields: ["product_type", "source"],
      },
      {
        fields: ["scraped_at"],
      },
      {
        fields: ["is_best_price"],
      },
    ],
  }
);

// Class methods
Price.getLatestByProduct = async function (productType) {
  return await this.findAll({
    where: { product_type: productType },
    order: [["scraped_at", "DESC"]],
    limit: Object.keys(PRICE_SOURCES).length,
  });
};

Price.getBestPrice = async function (productType) {
  return await this.findOne({
    where: {
      product_type: productType,
      is_best_price: true,
    },
    order: [["scraped_at", "DESC"]],
  });
};

Price.getPriceHistory = async function (productType, hours = 24) {
  const { Op } = require("sequelize");
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);

  return await this.findAll({
    where: {
      product_type: productType,
      scraped_at: {
        [Op.gte]: since,
      },
    },
    order: [["scraped_at", "ASC"]],
  });
};

Price.getPriceHistoryPaginated = async function (
  productType,
  { hours = 24, page = 1, limit = 20 } = {}
) {
  const { Op } = require("sequelize");
  const safeHours = Math.max(parseInt(hours) || 24, 1);
  const safePage = Math.max(parseInt(page) || 1, 1);
  const safeLimit = Math.max(parseInt(limit) || 20, 1);
  const offset = (safePage - 1) * safeLimit;
  const since = new Date(Date.now() - safeHours * 60 * 60 * 1000);

  return await this.findAndCountAll({
    where: {
      product_type: productType,
      scraped_at: {
        [Op.gte]: since,
      },
    },
    order: [["scraped_at", "DESC"]],
    limit: safeLimit,
    offset,
  });
};

Price.getPriceHistoryForChart = async function (
  productType,
  hours = 24,
  chartLimit = 500
) {
  const { Op } = require("sequelize");
  const safeHours = Math.max(parseInt(hours) || 24, 1);
  const safeLimit = Math.max(Math.min(parseInt(chartLimit) || 500, 1000), 1);
  const since = new Date(Date.now() - safeHours * 60 * 60 * 1000);

  return await this.findAll({
    where: {
      product_type: productType,
      scraped_at: {
        [Op.gte]: since,
      },
    },
    order: [["scraped_at", "ASC"]],
    limit: safeLimit,
  });
};

module.exports = Price;
