import {ArrayMinSize,ArrayMaxSize,ArrayUnique,IsArray,IsUUID} from 'class-validator';
export class PrepareF04DraftDto {
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(200)
    @ArrayUnique()
    @IsUUID('all',{each:true})
    training_ids!:string[];
}
