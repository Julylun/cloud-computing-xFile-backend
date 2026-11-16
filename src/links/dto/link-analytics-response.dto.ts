import { ApiProperty } from '@nestjs/swagger';

export class LinkAnalyticsPeriodDto {
  @ApiProperty({ example: 7 })
  days: number;

  @ApiProperty({ example: '2026-11-07' })
  from: string;

  @ApiProperty({ example: '2026-11-13' })
  to: string;
}

export class LinkAnalyticsTotalsDto {
  @ApiProperty({ example: 42 })
  view_count: number;

  @ApiProperty({ example: 12 })
  download_count: number;

  @ApiProperty({ example: 8 })
  unique_visitors: number;

  @ApiProperty({ example: '2026-11-13T10:25:00.000Z', nullable: true })
  last_accessed_at: Date | null;
}

export class LinkAnalyticsDailyDto {
  @ApiProperty({ example: '2026-11-13' })
  date: string;

  @ApiProperty({ example: 8 })
  view_count: number;

  @ApiProperty({ example: 3 })
  download_count: number;
}

export class LinkAnalyticsActivityDto {
  @ApiProperty({ enum: ['view', 'download'], example: 'download' })
  event_type: 'view' | 'download';

  @ApiProperty({ example: '2026-11-13T10:25:00.000Z' })
  occurred_at: Date;
}

export class LinkAnalyticsResponseDto {
  @ApiProperty({ example: 45 })
  file_id: number;

  @ApiProperty({
    example: {
      id: 45,
      name: 'project-report.pdf',
      title: 'Project report',
      share_path: '/3/files/project-report',
    },
  })
  file: {
    id: number;
    name: string;
    title: string | null;
    share_path: string;
  };

  @ApiProperty({ type: LinkAnalyticsPeriodDto })
  period: LinkAnalyticsPeriodDto;

  @ApiProperty({ type: LinkAnalyticsTotalsDto })
  totals: LinkAnalyticsTotalsDto;

  @ApiProperty({ type: LinkAnalyticsTotalsDto })
  all_time: LinkAnalyticsTotalsDto;

  @ApiProperty({ type: [LinkAnalyticsDailyDto] })
  daily: LinkAnalyticsDailyDto[];

  @ApiProperty({ type: [LinkAnalyticsActivityDto] })
  recent_activity: LinkAnalyticsActivityDto[];
}
