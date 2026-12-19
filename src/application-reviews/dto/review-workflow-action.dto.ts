import { IsISO8601, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ReviewApplicationReviewDto {
    @ApiProperty({ enum: ['APPROVE', 'RETURN'] })
    @IsIn(['APPROVE', 'RETURN'])
    action!: 'APPROVE' | 'RETURN';

    // Required by the HTTP validation pipe. Internal callers can bind to their service read.
    @ApiProperty({ description: 'Submission shown to the reviewer' })
    @IsISO8601()
    expected_submitted_at?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(4000)
    comment?: string;
}
