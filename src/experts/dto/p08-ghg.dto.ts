import {Type} from 'class-transformer';
import {ArrayMaxSize,ArrayMinSize,IsArray,IsDateString,IsIn,IsNumber,IsOptional,IsString,Length,Max,Min,ValidateNested} from 'class-validator';
export const GHG_ROLES=['VERIFIER','TEAM_LEADER','INDEPENDENT_REVIEWER'] as const;
export type GhgRole=typeof GHG_ROLES[number];
export class GhgCriterionDto {
 @IsString() @Length(1,60) key!:string;
 @IsString() @Length(5,1000) reference!:string;
 @IsString() @Length(10,4000) finding!:string;
}
export class GhgProjectDto {
 @IsIn(['INVENTORY','VERIFICATION']) kind!:'INVENTORY'|'VERIFICATION';
 @IsString() @Length(1,100) reference!:string;
 @IsString() @Length(1,200) organization!:string;
 @IsDateString() performed_date!:string;
 @IsString() @Length(1,100) criteria!:string;
 @IsString() @Length(1,200) sector!:string;
 @IsString() @Length(1,100) team_role!:string;
 @IsOptional() @IsNumber() @Min(0.01) @Max(1000) mandays?:number;
}
export class CreateGhgCaseDto {
 @IsString() @Length(1,200) sector!:string;
 @IsString() @Length(1,100) standard_code!:string;
 @IsIn(GHG_ROLES) qualification_role!:GhgRole;
 @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ValidateNested({each:true}) @Type(()=>GhgCriterionDto) criteria!:GhgCriterionDto[];
 @IsArray() @ArrayMaxSize(100) @ValidateNested({each:true}) @Type(()=>GhgProjectDto) projects!:GhgProjectDto[];
}
export class GhgDecisionDto {
 @IsIn(['APPROVE','REJECT','SUSPEND']) action!:'APPROVE'|'REJECT'|'SUSPEND';
 @IsString() @Length(20,4000) note!:string;
}
