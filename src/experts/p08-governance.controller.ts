import {Body,Controller,Get,Param,ParseUUIDPipe,Post,Req,UseGuards} from '@nestjs/common';
import {JwtAuthGuard} from '../auth/jwt-auth/jwt-auth.guard';
import {RolesGuard} from '../auth/roles.guard';
import {PermissionsGuard} from '../auth/permissions.guard';
import {Roles} from '../auth/roles.decorator';
import {Permissions} from '../auth/permissions.decorator';
import {getActorUserId} from '../security/security-request';
import type {SecurityRequest} from '../security/security-request';
import {P08GovernanceService} from './p08-governance.service';
import {CreateF06DraftDto,RecordF07Dto} from './dto/p08-governance.dto';

@Controller('p08/personnel')
@UseGuards(JwtAuthGuard,RolesGuard,PermissionsGuard)
@Roles('ADMIN')
@Permissions('experts.manage')
export class P08GovernanceController {
    constructor(private readonly service:P08GovernanceService){}
    @Get('f01-source') f01(){return this.service.f01Source();}
    @Get(':id/records') list(@Param('id',ParseUUIDPipe) id:string){return this.service.list(id);}
    @Post(':id/f06-draft') f06(@Param('id',ParseUUIDPipe) id:string,@Body() dto:CreateF06DraftDto,@Req() req:SecurityRequest){
        return this.service.createF06(id,dto,getActorUserId(req)??'');
    }
    @Post(':id/f07-assessment') f07(@Param('id',ParseUUIDPipe) id:string,@Body() dto:RecordF07Dto,@Req() req:SecurityRequest){
        return this.service.recordF07(id,dto,getActorUserId(req)??'');
    }
    @Get(':id/f10-evidence/:scopeId') f10(@Param('id',ParseUUIDPipe) id:string,@Param('scopeId',ParseUUIDPipe) scopeId:string){
        return this.service.f10Evidence(id,scopeId);
    }
}
