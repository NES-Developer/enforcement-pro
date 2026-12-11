import { Component, EventEmitter, Input, Output } from '@angular/core';
import { EnviroPost } from '../../models/enviro';
import { NotebookEntry } from '../../models/notebook-entry';
import { VEHICLE_STATES, WALK_OFF_STATEMENTS } from '../../models/walk-off';
import { DataService } from '../../services/enforcementpro/data.service';
import { applyWalkOffStatement, ensureWalkOff } from '../../helpers/walk-off';

@Component({
  selector: 'app-walk-off-fields',
  templateUrl: './walk-off-fields.component.html',
})
export class WalkOffFieldsComponent {
  @Input() enviro!: EnviroPost;
  @Input() notebook: NotebookEntry | null = null;
  @Input() showStatement = false;
  @Output() changed = new EventEmitter<void>();

  readonly statements = WALK_OFF_STATEMENTS;
  readonly vehicleStates = VEHICLE_STATES;

  constructor(private data: DataService) {}

  get walkOff() {
    return ensureWalkOff(this.enviro);
  }

  get makes() {
    return this.data.getCarMakes();
  }

  get colours() {
    return this.data.getCarColours();
  }

  get models() {
    const makeId = Number(ensureWalkOff(this.enviro).car_make_id);
    return this.data.getCarModels().filter(model => Number(model.car_make_id) === makeId);
  }

  save(): void {
    const walkOff = ensureWalkOff(this.enviro);
    walkOff.registration_plate = String(walkOff.registration_plate || '').toUpperCase();
    this.changed.emit();
  }

  onMakeChange(): void {
    const walkOff = ensureWalkOff(this.enviro);
    const stillValid = this.models.some(model => Number(model.id) === Number(walkOff.car_model_id));
    if (!stillValid) {
      walkOff.car_model_id = 0;
    }
    this.save();
  }

  onStatementChange(): void {
    applyWalkOffStatement(this.enviro, this.notebook, ensureWalkOff(this.enviro).statement_key);
    this.save();
  }
}
