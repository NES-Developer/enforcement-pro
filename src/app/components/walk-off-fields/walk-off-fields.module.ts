import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { WalkOffFieldsComponent } from './walk-off-fields.component';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule],
  declarations: [WalkOffFieldsComponent],
  exports: [WalkOffFieldsComponent],
})
export class WalkOffFieldsModule {}
