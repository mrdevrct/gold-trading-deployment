const tradingStatusService = require("../services/trading/tradingStatusService");
const { successResponse, errorResponse } = require("../utils/helpers");
const { RESPONSE_CODES, ERROR_MESSAGES } = require("../config/constants");
const logger = require("../utils/logger");

class TradingController {
  /**
   * وضعیت سراسری بازار
   * GET /api/trading/status
   */
  async getStatus(req, res) {
    try {
      const status = await tradingStatusService.getStatus();
      return res.json(successResponse(status));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }
}

module.exports = new TradingController();
