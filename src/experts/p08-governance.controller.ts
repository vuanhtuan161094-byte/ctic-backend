import {Body,Controller,Get,Param,ParseUUIDPipe,Post,Query,Req,StreamableFile,UseGuards} from '@nestjs/common';
import {JwtAuthGuard} from '../auth/jwt-auth/jwt-auth.guard';
import {RolesGuard} from '../auth/roles.guard';
import {PermissionsGuard} from '../auth/permissions.guard';
import {Roles} from '../auth/roles.decorator';
import {Permissions} from '../auth/permissions.decorator';
import {getActorUserId} from '../security/security-request';
import type {SecurityRequest} from '../security/security-request';
import {P08GovernanceService} from './p08-governance.service';
import {CreateF06DraftDto,RecordF07Dto,P08DecisionNoteDto,F07EffectivenessDto,F10AssessmentDto} from './dto/p08-governance.dto';

@Controller('p08/personnel')
@UseGuards(JwtAuthGuard,RolesGuard,PermissionsGuard)
@Roles('ADMIN')
@Permissions('experts.manage')
export class P08GovernanceController {
    constructor(private readonly service:P08GovernanceService){}
    @Get('f01-source') f01(){return this.service.f01AttestationStatus();}
    @Get('authority') authority(@Req() req:SecurityRequest){return this.service.canActAsQmr(getActorUserId(req)??'').then(qmr=>({qmr}));}
    @Post('f01-attest') attest(@Body() dto:P08DecisionNoteDto,@Req() req:SecurityRequest){return this.service.attestF01(dto.note,getActorUserId(req)??'');}
    @Post(':id/records/:recordId/f06-approve') approve(@Param('id',ParseUUIDPipe) id:string,@Param('recordId',ParseUUIDPipe) recordId:string,@Body() dto:P08DecisionNoteDto,@Req() req:SecurityRequest){
        return this.service.recordDecision(id,recordId,'F06_APPROVE',dto.note,getActorUserId(req)??'');
    }
    @Post(':id/records/:recordId/f07-follow-up') followUp(@Param('id',ParseUUIDPipe) id:string,@Param('recordId',ParseUUIDPipe) recordId:string,@Body() dto:P08DecisionNoteDto,@Req() req:SecurityRequest){
        return this.service.recordDecision(id,recordId,'F07_FOLLOW_UP',dto.note,getActorUserId(req)??'');
    }
    @Post(':id/records/:recordId/f07-effectiveness') effectiveness(@Param('id',ParseUUIDPipe) id:string,@Param('recordId',ParseUUIDPipe) recordId:string,@Body() dto:F07EffectivenessDto,@Req() req:SecurityRequest){
        return this.service.verifyF07Effectiveness(id,recordId,dto,getActorUserId(req)??'');
    }
    @Get(':id/records/:recordId/export') async export(@Param('id',ParseUUIDPipe) id:string,@Param('recordId',ParseUUIDPipe) recordId:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const {bytes,code}=await this.service.exportRecord(id,recordId,format,getActorUserId(req)??'');
        return new StreamableFile(bytes,{type:format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            disposition:'attachment; filename="'+code+'-CHUA-KY.'+format+'"',length:bytes.length});
    }
    @Get(':id/records') list(@Param('id',ParseUUIDPipe) id:string){return this.service.list(id);}
    @Post(':id/f06-draft') f06(@Param('id',ParseUUIDPipe) id:string,@Body() dto:CreateF06DraftDto,@Req() req:SecurityRequest){
        return this.service.createF06(id,dto,getActorUserId(req)??'');
    }
    @Post(':id/f07-assessment') f07(@Param('id',ParseUUIDPipe) id:string,@Body() dto:RecordF07Dto,@Req() req:SecurityRequest){
        return this.service.recordF07(id,dto,getActorUserId(req)??'');
    }
    @Get('f10-authority') f10Authority(@Req() req:SecurityRequest){return this.service.f10Authority(getActorUserId(req)??'');}
    @Post(':id/f10-assessment/:scopeId') saveF10(@Param('id',ParseUUIDPipe) id:string,@Param('scopeId',ParseUUIDPipe) scopeId:string,@Body() dto:F10AssessmentDto,@Req() req:SecurityRequest){
        return this.service.saveF10(id,scopeId,dto.criteria,dto.details,getActorUserId(req)??'');
    }
    @Post(':id/f10-review/:scopeId') reviewF10(@Param('id',ParseUUIDPipe) id:string,@Param('scopeId',ParseUUIDPipe) scopeId:string,@Body() dto:P08DecisionNoteDto,@Req() req:SecurityRequest){
        return this.service.reviewF10(id,scopeId,dto.note,getActorUserId(req)??'');
    }
    @Get(':id/f10-evidence/:scopeId') f10(@Param('id',ParseUUIDPipe) id:string,@Param('scopeId',ParseUUIDPipe) scopeId:string){
        return this.service.f10Evidence(id,scopeId);
    }
}

@Controller('p08/self')
@UseGuards(JwtAuthGuard)
export class P08SelfController {
    constructor(private readonly service:P08GovernanceService){}
    @Get('f06') list(@Req() req:SecurityRequest){return this.service.ownF06(getActorUserId(req)??'');}
    @Post('f06/:recordId/acknowledge') acknowledge(@Param('recordId',ParseUUIDPipe) recordId:string,@Body() dto:P08DecisionNoteDto,@Req() req:SecurityRequest){
        return this.service.acknowledgeOwnF06(recordId,dto.note,getActorUserId(req)??'');
    }
}
