import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TripReadGuard } from '../auth/trip-read.guard';
import { PaginationQueryDto } from '../common/pagination/pagination.dto';
import { LedgerService } from './ledger.service';

@Controller('trips/:tripId/ledger')
@UseGuards(JwtAuthGuard, TripReadGuard)
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  /** GET /trips/:tripId/ledger/balances — live balances for all members */
  @Get('balances')
  getBalances(@Param('tripId') tripId: string) {
    return this.ledgerService.getTripBalances(tripId);
  }

  /** GET /trips/:tripId/ledger/members/:memberId — paginated ledger history for a specific member */
  @Get('members/:memberId')
  getMemberLedger(
    @Param('tripId') tripId: string,
    @Param('memberId') memberId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.ledgerService.getMemberLedger(tripId, memberId, query);
  }

  /** GET /trips/:tripId/ledger — paginated full trip unified journal */
  @Get()
  getTripLedger(
    @Param('tripId') tripId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.ledgerService.getTripLedger(tripId, query);
  }
}
