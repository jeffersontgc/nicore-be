import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { FetchUserNotificationsArgs } from '../dto/fetch-user-notifications.args';
import { Notification } from '../entities/notification.entity';
import { UserNotificationsPaginated } from '../models/notifications';
import { NotificationsService } from '../services/notifications.service';

@Resolver(() => Notification)
export class NotificationsResolver {
  constructor(private readonly notificationsService: NotificationsService) {}

  /** Bandeja paginada de notificaciones del usuario autenticado. */
  @Query(() => UserNotificationsPaginated, { name: 'myNotifications' })
  @UseGuards(GqlAuthGuard)
  myNotifications(
    @CurrentUser() user: ValidatedUser,
    @Args() args: FetchUserNotificationsArgs,
  ) {
    return this.notificationsService.findAll(user.uuid, args);
  }

  /** Detalle de una notificación por su uuid. */
  @Query(() => Notification, { name: 'notification' })
  @UseGuards(GqlAuthGuard)
  findOne(@Args('uuid', { type: () => String }) uuid: string) {
    return this.notificationsService.findOne(uuid);
  }
}
