import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/utils/design_scale.dart';

/// Vertical timeline showing NFT ownership history (mint → handoff → transfer).
class OwnershipTimeline extends StatelessWidget {
  const OwnershipTimeline({super.key, required this.events});

  final List<TimelineEvent> events;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: <Widget>[
        for (int i = 0; i < events.length; i++)
          _TimelineRow(
            event: events[i],
            isLast: i == events.length - 1,
          ),
      ],
    );
  }
}

class _TimelineRow extends StatelessWidget {
  const _TimelineRow({required this.event, required this.isLast});

  final TimelineEvent event;
  final bool isLast;

  @override
  Widget build(BuildContext context) {
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          // Indicator column.
          Column(
            children: <Widget>[
              Container(
                width: context.ss(22),
                height: context.ss(22),
                decoration: BoxDecoration(
                  gradient: event.isCurrent ? null : AppGradients.primary,
                  color: event.isCurrent ? AppColors.primary : null,
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: Icon(
                  event.isCurrent ? Icons.person : Icons.check,
                  color: Colors.white,
                  size: 12,
                ),
              ),
              if (!isLast)
                Expanded(
                  child: Container(
                    width: 2,
                    color: AppColors.primary.withValues(alpha: 0.35),
                  ),
                ),
            ],
          ),
          SizedBox(width: context.sx(12)),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: isLast ? 0 : context.sy(6)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Expanded(
                        child: Text(
                          event.title,
                          style: AppTypography.sized(12,
                                  base: AppTypography.labelLG)
                              .copyWith(
                            height: 1.1,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        event.timestamp,
                        style:
                            AppTypography.sized(10, base: AppTypography.bodySM)
                                .copyWith(
                          color: AppColors.textHint,
                          height: 1.1,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    event.actor,
                    style: AppTypography.sized(11).copyWith(
                      height: 1.1,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class TimelineEvent {
  const TimelineEvent({
    required this.title,
    required this.actor,
    required this.timestamp,
    this.isCurrent = false,
  });

  final String title;
  final String actor;
  final String timestamp;
  final bool isCurrent;
}
