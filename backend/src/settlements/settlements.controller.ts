import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TripReadGuard } from '../auth/trip-read.guard';
import { LedgerService } from '../ledger/ledger.service';
import {
  SettlementSuggestionService,
  SettlementSuggestionsResponse,
} from './settlement-suggestion.service';

@Controller('trips/:tripId/settlements')
@UseGuards(JwtAuthGuard, TripReadGuard)
export class SettlementsController {
  constructor(
    private readonly ledgerService: LedgerService,
    private readonly settlementSuggestionService: SettlementSuggestionService,
  ) {}

  /**
   * GET /trips/:tripId/settlements/suggestions
   * Computes read-only debt simplification suggestions based on live balances.
   */
  @Get('suggestions')
  async getSuggestions(
    @Param('tripId') tripId: string,
  ): Promise<SettlementSuggestionsResponse> {
    const { balances } = await this.ledgerService.getTripBalances(tripId);
    const suggestedSettlements =
      this.settlementSuggestionService.computeSuggestedSettlements(balances);

    return {
      tripId,
      suggestedSettlements,
    };
  }
}
