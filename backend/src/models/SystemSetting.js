const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");

const SystemSetting = sequelize.define(
  "SystemSetting",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    key: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    value: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    type: {
      type: DataTypes.ENUM("string", "number", "boolean", "json"),
      allowNull: false,
      defaultValue: "string",
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    is_public: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: "Whether this setting can be accessed by non-admin users",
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
    tableName: "system_settings",
    timestamps: true,
    underscored: true,
    indexes: [
      {
        fields: ["key"],
        unique: true,
      },
    ],
  }
);

// Instance methods
SystemSetting.prototype.getParsedValue = function () {
  if (!this.value) return null;

  switch (this.type) {
    case "number":
      return parseFloat(this.value);
    case "boolean":
      return this.value === "true";
    case "json":
      try {
        return JSON.parse(this.value);
      } catch {
        return null;
      }
    default:
      return this.value;
  }
};

// Class methods
SystemSetting.get = async function (key) {
  const setting = await this.findOne({ where: { key } });
  return setting ? setting.getParsedValue() : null;
};

SystemSetting.set = async function (
  key,
  value,
  type = "string",
  description = null
) {
  const stringValue = type === "json" ? JSON.stringify(value) : String(value);

  const [setting] = await this.findOrCreate({
    where: { key },
    defaults: {
      value: stringValue,
      type,
      description,
    },
  });

  if (setting) {
    setting.value = stringValue;
    setting.type = type;
    if (description) setting.description = description;
    await setting.save();
  }

  return setting;
};

SystemSetting.getMultiple = async function (keys) {
  const settings = await this.findAll({
    where: { key: keys },
  });

  return settings.reduce((acc, setting) => {
    acc[setting.key] = setting.getParsedValue();
    return acc;
  }, {});
};

SystemSetting.getPublicSettings = async function () {
  const settings = await this.findAll({
    where: { is_public: true },
  });

  return settings.reduce((acc, setting) => {
    acc[setting.key] = setting.getParsedValue();
    return acc;
  }, {});
};

module.exports = SystemSetting;
