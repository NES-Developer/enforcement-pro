import { Component, EventEmitter, Input, Output } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { EnviroPost } from '../../models/enviro';
import { NotebookEntry } from '../../models/notebook-entry';
import { VEHICLE_STATES, WALK_OFF_STATEMENTS } from '../../models/walk-off';
import { DataService } from '../../services/enforcementpro/data.service';
import { ApiService } from '../../services/enforcementpro/api.service';
import { applyWalkOffStatement, ensureWalkOff } from '../../helpers/walk-off';
import { applyVehicleLookup } from '../../helpers/vehicle-lookup';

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
  lookingUp = false;
  lookupMessage = '';
  lookupError = '';

  constructor(
    private data: DataService,
    private api: ApiService,
  ) {}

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

  get hasRegistration(): boolean {
    return String(this.walkOff.registration_plate || '').trim().length > 0;
  }

  onPlateInput(event: any): void {
    const next = String(event?.detail?.value ?? '');
    const previous = String(this.walkOff.registration_plate || '');
    if (next.trim().toUpperCase() === previous.trim().toUpperCase()) {
      return;
    }
    this.walkOff.registration_plate = next;
    this.lookupMessage = '';
    this.lookupError = '';
  }

  async lookupVehicle(): Promise<void> {
    const plate = String(this.walkOff.registration_plate || '').trim();
    if (!plate || this.lookingUp) {
      return;
    }

    this.lookingUp = true;
    this.lookupMessage = '';
    this.lookupError = '';
    try {
      const result = await firstValueFrom(this.api.lookupVehicle(plate));
      this.lookupMessage = applyVehicleLookup(this.walkOff, result, {
        makes: this.makes,
        models: this.data.getCarModels(),
        colours: this.colours,
      });
      this.save();
    } catch (error: any) {
      this.lookupError = error?.message || 'Vehicle lookup failed.';
    } finally {
      this.lookingUp = false;
    }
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
