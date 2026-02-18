const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");
const { USER_ROLES, VIP_TIERS } = require("../config/constants");
const bcrypt = require("bcryptjs");

const User = sequelize.define(
  "User",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    username: {
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true,
      validate: {
        len: [3, 50],
        is: /^[a-zA-Z0-9_]+$/,
      },
    },
    password: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    full_name: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    phone: {
      type: DataTypes.STRING(20),
      allowNull: false,
      unique: true,
      validate: {
        is: /^09\d{9}$/,
      },
    },
    role: {
      type: DataTypes.ENUM(...Object.values(USER_ROLES)),
      allowNull: false,
      defaultValue: USER_ROLES.USER,
    },
    vip_tier: {
      type: DataTypes.ENUM(...Object.values(VIP_TIERS)),
      allowNull: true,
      defaultValue: null,
    },
    vip_discount: {
      type: DataTypes.DECIMAL(5, 4),
      allowNull: false,
      defaultValue: 0,
      validate: {
        min: 0,
        max: 1,
      },
    },
    user_fee: {
      type: DataTypes.DECIMAL(5, 4),
      allowNull: false,
      defaultValue: 0.002, // 0.2%
      validate: {
        min: 0,
        max: 1,
      },
    },
    tax_percent: {
      type: DataTypes.DECIMAL(5, 4),
      allowNull: true,
      defaultValue: null,
      validate: {
        min: 0,
        max: 1,
      },
      comment: "کارمزد/مالیات اختصاصی کاربر (بر حسب درصد، مثلاً 0.09 برای 9%)",
    },
    daily_limit: {
      type: DataTypes.BIGINT,
      allowNull: true,
      defaultValue: 100000000, // 100 million Tomans
    },
    transaction_limit: {
      type: DataTypes.BIGINT,
      allowNull: true,
      defaultValue: 50000000, // 50 million Tomans
    },
    is_active: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    is_verified: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    email_verified_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    last_login_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    last_login_ip: {
      type: DataTypes.STRING(45),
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
    tableName: "users",
    timestamps: true,
    underscored: true,
    hooks: {
      beforeCreate: async (user) => {
        if (user.password) {
          user.password = await bcrypt.hash(user.password, 12);
        }
      },
      beforeUpdate: async (user) => {
        if (user.changed("password")) {
          user.password = await bcrypt.hash(user.password, 12);
        }
      },
    },
  }
);

// Instance methods
User.prototype.comparePassword = async function (password) {
  return await bcrypt.compare(password, this.password);
};

User.prototype.toJSON = function () {
  const values = { ...this.get() };
  delete values.password;
  return values;
};

User.prototype.isAdmin = function () {
  return [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(this.role);
};

User.prototype.isSuperAdmin = function () {
  return this.role === USER_ROLES.SUPER_ADMIN;
};

User.prototype.isVIP = function () {
  return this.vip_tier !== null;
};

// Class methods
User.findByUsername = async function (username) {
  return await this.findOne({ where: { username } });
};

User.findByEmail = async function (email) {
  return await this.findOne({ where: { email } });
};

// Associations
User.associate = (models) => {
  User.hasMany(models.Order, {
    foreignKey: "user_id",
    as: "orders",
  });
};

module.exports = User;
