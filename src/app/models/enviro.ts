import { IonDatetime } from "@ionic/angular";
import { NotebookEntry } from "./notebook-entry";
import { WalkOffDetails } from "./walk-off";
import moment from 'moment';  // Import moment.js for date formatting

export class EnviroPost {

   local_id: string = '';
   enviro_id: number = 0;
   fpn_number: string = '';
   barcode: string = '';

   salutation: string = '';
   first_name: string = '';
   last_name: string = '';
   address: string = '';
   town: string = '';
   county: string = 'United Kingdom';
   post_code: string = '';
   date_of_birth: string = '';

   phone: string = '';
   email: string = '';

   // ethnicity_id: number = 0;
   // gender: string = '';
   is_bwc_active: string = '';
   proof_of_address: string = '';
   proof_of_id: string = '';
   // ref_no: string = '';
   site_id: number = 0;
   zone_id: number = 0;
   officer_id: number = 0;
   offence_id: number = 0;
   offence_type_id: number = 0;
   language: string = 'English';
   admin_id: number = 0;
   offender_id: number = 0;
   subject_type: 'offender' | 'walkoff' = 'offender';
   walk_off: WalkOffDetails = new WalkOffDetails();
   offence_images_timestamped: boolean = false;
   prefix_id: number = 0;
   location_id: number = 0;
   action_id: number = 0;
   // caution: string = '';
   // second_caution: string = '';
   offender_reply: string = '';
   description: string = '';
   description_waste: string = '';
   offence_location: string = '';
   offence_postal_code: string = '';
   land_type_id: number = 0;
   town_area: string = '';
   poi_prefix_id: number = 0;
   poi: string = '';
   // visibility_id: number = 0;
   // weather_id: number = 0;

   manual_time: boolean = false;
   offence_datetime: string = moment().format('YYYY-MM-DDTHH:mm:ss');
   issue_datetime: string = moment().format('YYYY-MM-DDTHH:mm:ss');
   fpn_issued: number = 0;
   is_id_verified: string = '';
   is_address_verified: string = '';
   lat: string = '0';
   lng: string = '0';
   // is_witness_available: string = '';
   // witness_name: string = '';
   // witness_phone: string = '';
   // witness_address: string = '';
   // witness_statement: string = '';
   // officer_statement: string = '';
   signature: string = '';
   offence_images: string[] = [];
   case_key: string = '';
   image_meta: { key: string; label: '' | 'offender' | 'evidence' | 'other' }[] = [];
   notebook_entries: NotebookEntry = new NotebookEntry();
}