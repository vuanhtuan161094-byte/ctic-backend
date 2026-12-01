import {
  Module,
} from '@nestjs/common';

import { ExpertAccountBoundaryService } from './expert-account-boundary.service';
import { ExpertsController } from './experts.controller';
import { ExpertsService } from './experts.service';
import { P08GovernanceController, P08SelfController } from './p08-governance.controller';
import { P08PlanFormsController } from './p08-plan-forms.controller';
import { P08PlanFormsService } from './p08-plan-forms.service';
import { P08GovernanceService } from './p08-governance.service';

@Module({
  controllers: [
    ExpertsController,
    P08GovernanceController,
    P08SelfController,
    P08PlanFormsController,
  ],

  providers: [
    P08GovernanceService,
    P08PlanFormsService,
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
