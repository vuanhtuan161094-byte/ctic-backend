import {
  Module,
} from '@nestjs/common';

import { ExpertAccountBoundaryService } from './expert-account-boundary.service';
import { ExpertsController } from './experts.controller';
import { ExpertsService } from './experts.service';
import { P08GovernanceController, P08SelfController } from './p08-governance.controller';
import { P08PlanFormsController } from './p08-plan-forms.controller';
import { P08PlanFormsService } from './p08-plan-forms.service';
import { P08GhgService } from './p08-ghg.service';
import { P08GhgController } from './p08-ghg.controller';
import { P08GovernanceService } from './p08-governance.service';

@Module({
  controllers: [
    ExpertsController,
    P08GovernanceController,
    P08SelfController,
    P08PlanFormsController,
    P08GhgController,
  ],

  providers: [
    P08GovernanceService,
    P08PlanFormsService,
    P08GhgService,
    {
      provide: ExpertsService,
      useClass: ExpertAccountBoundaryService,
    },
  ],

  exports: [
    ExpertsService,
  ],
})
export class ExpertsModule { }
