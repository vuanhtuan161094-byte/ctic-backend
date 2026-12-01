import {Type} from 'class-transformer';
import {ArrayMinSize,ArrayMaxSize,IsArray,IsDateString,IsInt,IsIn,IsString,IsUUID,Length,Max,Min,ValidateNested} from 'class-validator';
export class CreateF06DraftDto {
    @IsDateString() assignment_date!:string;
    @IsString() @Length(1,100) job_title!:string;
    @IsString() @Length(1,100) department!:string;
    @IsString() @Length(10,4000) competence_basis!:string;
    @IsString() @Length(1,4000) main_jobs!:string;
    @IsString() @Length(1,4000) supporting_jobs!:string;
    @IsString() @Length(1,4000) authority!:string;
}
export class F07RatingDto {
    @IsInt() @Min(1) @Max(10) criterion!:number;
    @IsInt() @Min(1) @Max(5) score!:number;
    @IsString() @Length(0,2000) required_action!:string;
}
export class RecordF07Dto {
    @IsDateString() assessment_date!:string;
    @IsString() @Length(1,100) job_title!:string;
    @IsString() @Length(1,100) department!:string;
    @IsString() @Length(1,4000) conclusion!:string;
    @IsArray() @ArrayMinSize(10) @ArrayMaxSize(10) @ValidateNested({each:true}) @Type(()=>F07RatingDto)
    ratings!:F07RatingDto[];
}

export class P08DecisionNoteDto { @IsString() @Length(20,4000) note!:string; }

export class F07EffectivenessResultDto {
    @IsInt() @Min(1) @Max(10) criterion!:number;
    @IsIn(['EFFECTIVE','INEFFECTIVE']) result!:'EFFECTIVE'|'INEFFECTIVE';
    @IsString() @Length(5,1000) evidence_reference!:string;
    @IsString() @Length(20,4000) verification_note!:string;
}
export class F07EffectivenessDto {
    @IsDateString() verification_date!:string;
    @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ValidateNested({each:true}) @Type(()=>F07EffectivenessResultDto)
    results!:F07EffectivenessResultDto[];
}

export class F10CriterionDto {
 @IsInt() @Min(1) @Max(7) criterion!:number;
 @IsIn(['SATISFIED','NOT_SATISFIED','NOT_APPLICABLE']) result!:'SATISFIED'|'NOT_SATISFIED'|'NOT_APPLICABLE';
 @IsArray() @ArrayMaxSize(100) @IsUUID(undefined,{each:true}) evidence_ids!:string[];
 @IsString() @Length(10,4000) finding!:string;
}
export class F10AssessmentDto {
 @IsArray() @ArrayMinSize(7) @ArrayMaxSize(7) @ValidateNested({each:true}) @Type(()=>F10CriterionDto) criteria!:F10CriterionDto[];
}
