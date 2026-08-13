import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { CashRegister } from '../entities/cash-register.entity';
import { CashRegistersPaginated } from '../models/cash-registers';
import { FetchCashRegistersArgs } from '../dto/fetch-cash-registers.args';
import { CashRegistersService } from '../services/cash-registers.service';

/** Resolver de consultas de cajas registradoras. */
@Resolver(() => CashRegister)
export class CashRegistersResolver {
  constructor(private readonly cashRegistersService: CashRegistersService) {}

  /** Lista paginada de cajas registradoras. */
  @UseGuards(GqlAuthGuard)
  @Query(() => CashRegistersPaginated, { name: 'cashRegisters' })
  cashRegisters(@Args() args: FetchCashRegistersArgs) {
    return this.cashRegistersService.findAll(args);
  }

  /** Obtiene una caja registradora por su UUID. */
  @UseGuards(GqlAuthGuard)
  @Query(() => CashRegister, { name: 'cashRegister' })
  cashRegister(@Args('uuid', { type: () => String }) uuid: string) {
    return this.cashRegistersService.findOne(uuid);
  }
}
