import {IsString,IsUUID,Length} from 'class-validator';
export class VerifyF02Dto {
    @IsUUID()
    file_id!:string;
    @IsString()
    @Length(20,4000)
    verification_note!:string;
}
