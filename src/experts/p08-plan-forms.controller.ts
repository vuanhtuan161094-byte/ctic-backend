import {BadRequestException,Controller,Get,Param,ParseUUIDPipe,Query,Req,StreamableFile,UseGuards} from '@nestjs/common';
import {JwtAuthGuard} from '../auth/jwt-auth/jwt-auth.guard';
import {RolesGuard} from '../auth/roles.guard';
import {PermissionsGuard} from '../auth/permissions.guard';
import {Roles} from '../auth/roles.decorator';
import {Permissions} from '../auth/permissions.decorator';
import {getActorUserId} from '../security/security-request';
import type {SecurityRequest} from '../security/security-request';
import {P08PlanFormsService} from './p08-plan-forms.service';
@Controller('p08/forms')
@UseGuards(JwtAuthGuard,RolesGuard,PermissionsGuard)
@Roles('ADMIN')
@Permissions('experts.manage')
export class P08PlanFormsController{
    constructor(private readonly service:P08PlanFormsService){}
    private code(value:string){if(value==='f03')return 'F.03-P.08';if(value==='f12')return 'F.12-P.08';throw new BadRequestException('Mã biểu mẫu không hợp lệ');}
    private file(bytes:Buffer,code:string,format:string){return new StreamableFile(bytes,{type:format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        disposition:'attachment; filename="'+code+'-CHUA-KY.'+format+'"',length:bytes.length});}
    @Get('plan/:form') preview(@Param('form') form:string,@Query('from') from:string,@Query('to') to:string){return this.service.plan(this.code(form),from,to);}
    @Get('plan/:form/export') async exportPlan(@Param('form') form:string,@Query('from') from:string,@Query('to') to:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const data=await this.service.plan(this.code(form),from,to);
        return this.file(await this.service.export(data.form_code,format,getActorUserId(req)??'',data.fields,data.rows,{from,to}),data.form_code,format);
    }
    @Get('f08/:expertId/export') async exportProfile(@Param('expertId',ParseUUIDPipe) expertId:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const data=await this.service.profileUpdate(expertId);
        return this.file(await this.service.export(data.form_code,format,getActorUserId(req)??'',data.fields,data.rows,{expertId}),data.form_code,format);
    }
    @Get('f08-ghg/:expertId/export') async exportGhgProfile(@Param('expertId',ParseUUIDPipe) expertId:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const data=await this.service.ghgProfile(expertId);
        return this.file(await this.service.export(data.form_code,format,getActorUserId(req)??'',data.fields,data.rows,{expertId}),data.form_code,format);
    }
    @Get('f10/:expertId/:scopeId/export') async exportApproval(@Param('expertId',ParseUUIDPipe) expertId:string,@Param('scopeId',ParseUUIDPipe) scopeId:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const data=await this.service.approvalDraft(expertId,scopeId,'qms');
        return this.file(await this.service.export(data.form_code,format,getActorUserId(req)??'',data.fields,data.rows,{expertId,scopeId}),data.form_code,format);
    }
    @Get('f10-ghg/:expertId/:caseId/export') async exportGhgCase(@Param('expertId',ParseUUIDPipe) expertId:string,@Param('caseId',ParseUUIDPipe) caseId:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const data=await this.service.ghgCaseDraft(expertId,caseId);
        return this.file(await this.service.export(data.form_code,format,getActorUserId(req)??'',data.fields,data.rows,{expertId,caseId}),data.form_code,format);
    }
    @Get('f10-ghg/:expertId/export') async exportGhgApproval(@Param('expertId',ParseUUIDPipe) expertId:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const data=await this.service.approvalDraft(expertId,undefined,'ghg');
        return this.file(await this.service.export(data.form_code,format,getActorUserId(req)??'',data.fields,data.rows,{expertId}),data.form_code,format);
    }
    @Get('f09/:expertId/:monitoringId/export') async exportWitness(@Param('expertId',ParseUUIDPipe) expertId:string,@Param('monitoringId',ParseUUIDPipe) monitoringId:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const data=await this.service.witness(expertId,monitoringId);
        return this.file(await this.service.export(data.form_code,format,getActorUserId(req)??'',data.fields,data.rows,{expertId,monitoringId}),data.form_code,format);
    }
    @Get('f05/:expertId/:trainingId/export') async exportEvaluation(@Param('expertId',ParseUUIDPipe) expertId:string,@Param('trainingId',ParseUUIDPipe) trainingId:string,@Query('format') format:string,@Req() req:SecurityRequest){
        const data=await this.service.evaluation(expertId,trainingId);
        return this.file(await this.service.export(data.form_code,format,getActorUserId(req)??'',data.fields,data.rows,{expertId,trainingId}),data.form_code,format);
    }
}
