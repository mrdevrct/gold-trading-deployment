const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");

const OTP_STATUSES = {
  SENT: "sent",
  VERIFIED: "verified",
  EXPIRED: "expired",
  FAILED: "failed",
};

const OTPCode = sequelize.define(
  "OTPCode",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "users",
        key: "id",
      },
    },
    phone: {
      type: DataTypes.STRING(20),
      allowNull: false,
      validate: {
        is: /^09\d{9}$/,
      },
    },
    code: {
      type: DataTypes.STRING(10),
      allowNull: false,
    },
    purpose: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "login",
    },
    status: {
      type: DataTypes.ENUM(...Object.values(OTP_STATUSES)),
      allowNull: false,
      defaultValue: OTP_STATUSES.SENT,
    },
    attempts: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    resend_count: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    verified_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    metadata: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: {},
    },
  },
  {
    tableName: "otp_codes",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    indexes: [
      { fields: ["phone"] },
      { fields: ["purpose"] },
      { fields: ["status"] },
      { fields: ["expires_at"] },
      { fields: ["phone", "purpose"] },
      { fields: ["phone", "code", "purpose"] },
    ],
  }
);

OTPCode.STATUSES = OTP_STATUSES;

OTPCode.associate = (models) => {
  OTPCode.belongsTo(models.User, {
    foreignKey: "user_id",
    as: "user",
  });
};

module.exports = OTPCode;
