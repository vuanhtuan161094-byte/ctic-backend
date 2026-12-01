import {Body,Controller,Get,Param,ParseUUIDPipe,Post,Req,UseGuards} from '@nestjs/common';
import {JwtAuthGuard} from '../auth/jwt-auth/jwt-auth.guard';
import {RolesGuard} from '../auth/roles.guard';
import {PermissionsGuard} from '../auth/permissions.guard';
import {Roles} from '../auth/roles.decorator';
import {Permissions} from '../auth/permissions.decorator';
import {getActorUserId} from '../security/security-request';
import type {SecurityRequest} from '../security/security-request';
import {P08GhgService,GHG_CRITERIA} from './p08-ghg.service';
import {CreateGhgCaseDto,GhgDecisionDto} from './dto/p08-ghg.dto';
@Controller('p08/ghg')
@UseGuards(JwtAuthGuard,RolesGuard,PermissionsGuard)
@Roles('ADMIN')
@Permissions('experts.manage')
export class P08GhgController {
 constructor(private readonly service:P08GhgService){}
 @Get('criteria') criteria(){return GHG_CRITERIA;}
 @Get(':expertId') list(@Param('expertId',ParseUUIDPipe) id:string){return this.service.list(id);}
 @Post(':expertId') create(@Param('expertId',ParseUUIDPipe) id:string,@Body() dto:CreateGhgCaseDto,@Req() req:SecurityRequest){
  return this.service.create(id,dto,getActorUserId(req)??'');
 }
 @Post(':expertId/:caseId/decision') decision(@Param('expertId',ParseUUIDPipe) id:string,@Param('caseId',ParseUUIDPipe) caseId:string,@Body() dto:GhgDecisionDto,@Req() req:SecurityRequest){
  return this.service.decision(id,caseId,dto,getActorUserId(req)??'');
 }
}
