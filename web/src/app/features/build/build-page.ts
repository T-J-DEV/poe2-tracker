import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { A11yModule } from '@angular/cdk/a11y';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { CharacterBuild, GearEntry, GearSlot, PassiveMilestone, SkillGroup } from '../../tracker-models';
import type { BuildPhase } from '../../tracker-store.contract';
import { TrackerStoreService } from '../../tracker-store.service';

const GEAR_SLOTS: readonly GearSlot[] = ['weapon', 'offhand', 'helmet', 'body-armour', 'gloves', 'boots', 'belt', 'amulet', 'ring-1', 'ring-2'];

type GearForm = FormGroup<{ id: FormControl<string>; slot: FormControl<GearSlot>; itemName: FormControl<string>; baseType: FormControl<string>; mods: FormArray<FormControl<string>>; notes: FormControl<string> }>;
type SkillForm = FormGroup<{ id: FormControl<string>; activeSkill: FormControl<string>; supports: FormArray<FormControl<string>>; notes: FormControl<string> }>;
type MilestoneForm = FormGroup<{ id: FormControl<string>; level: FormControl<number>; title: FormControl<string>; completed: FormControl<boolean>; notes: FormControl<string> }>;

@Component({
  selector: 'app-build-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatButtonModule, MatCardModule, A11yModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatCheckboxModule],
  template: `
    <div class="build-page">
      <header class="page-head">
        <div><p class="eyebrow">CHARACTER PLANNING</p><h1>Build planner</h1><p class="intro">Compare what you have with what you’re building toward. No simulated stats.</p></div>
        @if (character()) { <span class="character-tag">{{ character()!.name }}</span> }
      </header>
      @if (!character()) {
        <mat-card class="empty-state"><mat-icon>person_search</mat-icon><h2>No active character</h2><p>Select or create a character to plan its gear, skills, and passive milestones.</p></mat-card>
      } @else {
        <section class="build-notes" aria-label="Build notes">
          @for (phase of phases; track phase) {
            <mat-card class="notes-card" role="group" [attr.aria-label]="phaseLabel(phase) + ' build'" [class.planned-card]="phase === 'planned'">
              <div class="section-kicker">{{ phaseLabel(phase) }} BUILD</div>
              <mat-form-field appearance="outline"><mat-label>Build name</mat-label><input matInput [value]="build(phase).name" (change)="patchBuild(phase, {name: inputValue($event)})"></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>Notes</mat-label><textarea matInput rows="2" [value]="build(phase).notes" (change)="patchBuild(phase, {notes: inputValue($event)})" placeholder="Goals, links, or reminders"></textarea></mat-form-field>
            </mat-card>
          }
        </section>
        <section class="compare-grid" aria-label="Current and planned builds">
          @for (phase of phases; track phase) {
            <div class="phase-column" role="group" [attr.aria-label]="phaseLabel(phase) + ' build'" [class.planned-column]="phase === 'planned'">
              <div class="phase-heading"><div><span class="phase-dot"></span><h2>{{ phaseLabel(phase) }}</h2></div><span class="phase-count">{{ build(phase).gear.length }} gear · {{ build(phase).skillGroups.length }} skills</span></div>
              <mat-card class="section-card">
                <div class="section-title"><div><span class="section-index">01</span><h3>Equipment</h3></div><button mat-stroked-button type="button" (click)="addGear(phase)"><mat-icon>add</mat-icon>Add item</button></div>
                @if (build(phase).gear.length) {
                  <div class="entries">
                    @for (item of build(phase).gear; track item.id) {
                      <article class="entry" [class.changed]="isGearDifferent(phase, item)">
                        <div class="entry-top"><span class="slot-label">{{ slotLabel(item.slot) }}</span><button mat-icon-button [attr.aria-label]="'Remove gear item ' + (item.itemName || slotLabel(item.slot))" (click)="removeGear(phase,item.id)"><mat-icon>close</mat-icon></button></div>
                        <div class="item-title">{{ item.itemName || 'Unnamed item' }}</div><div class="base-type">{{ item.baseType }}</div>
                        @if (item.mods.length) { <div class="mod-list">@for (mod of item.mods; track $index) { <span class="chip">{{ mod }}</span> }</div> }
                        @if (item.notes) { <p class="entry-note">{{ item.notes }}</p> }
                        <button class="text-action" mat-button type="button" (click)="editGear(phase,item)">Edit item</button>
                      </article>
                    } @empty { <p class="empty-inline">No gear recorded for this build.</p> }
                  </div>
                } @else { <div class="section-empty"><mat-icon>inventory_2</mat-icon><p>No equipment yet</p><span>Add an item to start comparing slots and modifiers.</span></div> }
              </mat-card>
              <mat-card class="section-card">
                <div class="section-title"><div><span class="section-index">02</span><h3>Skill groups</h3></div><button mat-stroked-button type="button" (click)="addSkill(phase)"><mat-icon>add</mat-icon>Add group</button></div>
                @for (group of build(phase).skillGroups; track group.id) {
                  <article class="skill-entry" [class.changed]="isSkillDifferent(phase,group)"><div class="entry-top"><span class="slot-label">ACTIVE SKILL</span><button mat-icon-button [attr.aria-label]="'Remove skill group ' + (group.activeSkill)" (click)="removeSkill(phase,group.id)"><mat-icon>close</mat-icon></button></div><h4>{{ group.activeSkill }}</h4><div class="supports"><span class="supports-label">SUPPORTS</span>@for (support of group.supports; track $index) { <span class="chip">{{ support }}</span> } @empty { <span class="muted">None listed</span> }</div>@if(group.notes){<p class="entry-note">{{group.notes}}</p>}<button class="text-action" mat-button type="button" (click)="editSkill(phase,group)">Edit group</button></article>
                } @empty { <div class="section-empty compact"><mat-icon>auto_awesome</mat-icon><p>No skill groups</p><span>Add active gems and supports.</span></div> }
              </mat-card>
              <mat-card class="section-card">
                <div class="section-title"><div><span class="section-index">03</span><h3>Passive milestones</h3></div><button mat-stroked-button type="button" (click)="addMilestone(phase)"><mat-icon>add</mat-icon>Add milestone</button></div>
                @for (milestone of build(phase).passiveMilestones; track milestone.id) {
                  <article class="milestone" [class.completed]="milestone.completed" [class.changed]="isMilestoneDifferent(phase,milestone)"><div class="milestone-level">{{ milestone.level }}</div><div class="milestone-copy"><strong>{{ milestone.title }}</strong>@if(milestone.notes){<span>{{milestone.notes}}</span>}</div><mat-checkbox [aria-label]="'Done: ' + milestone.title" [checked]="milestone.completed" (change)="toggleMilestone(phase,milestone)">Done</mat-checkbox><button mat-icon-button [attr.aria-label]="'Edit milestone ' + (milestone.title)" (click)="editMilestone(phase,milestone)"><mat-icon>edit</mat-icon></button><button mat-icon-button [attr.aria-label]="'Remove milestone ' + (milestone.title)" (click)="removeMilestone(phase,milestone.id)"><mat-icon>close</mat-icon></button></article>
                } @empty { <div class="section-empty compact"><mat-icon>route</mat-icon><p>No passive milestones</p><span>Track the next notable allocation.</span></div> }
              </mat-card>
            </div>
          }
        </section>
      }
      @if (editor(); as state) {
        <div class="editor-backdrop" role="presentation">
          <section class="editor" role="dialog" cdkTrapFocus cdkTrapFocusAutoCapture (keydown.escape)="closeEditor()" aria-modal="true" [attr.aria-label]="state.title">
            <div class="editor-head"><div><span class="section-kicker">{{ phaseLabel(state.phase) }} BUILD</span><h2>{{ state.title }}</h2></div><button mat-icon-button aria-label="Close editor" (click)="closeEditor()"><mat-icon>close</mat-icon></button></div>
            @if (state.kind === 'gear') {
              <form [formGroup]="gearForm" (ngSubmit)="saveGear()"><mat-form-field appearance="outline"><mat-label>Slot</mat-label><mat-select formControlName="slot">@for (slot of gearSlots; track slot) {<mat-option [value]="slot">{{slotLabel(slot)}}</mat-option>}</mat-select></mat-form-field><mat-form-field appearance="outline"><mat-label>Item name</mat-label><input matInput formControlName="itemName" required></mat-form-field><mat-form-field appearance="outline"><mat-label>Base type</mat-label><input matInput formControlName="baseType"></mat-form-field><div class="form-array-head"><span>Modifiers</span><button mat-button type="button" (click)="addFormLine(gearForm.controls.mods)">Add modifier</button></div><div formArrayName="mods">@for (control of gearForm.controls.mods.controls; track $index; let i = $index) {<mat-form-field appearance="outline"><mat-label>Modifier {{i + 1}}</mat-label><input matInput [formControlName]="i"><button mat-icon-button matSuffix type="button" [attr.aria-label]="'Remove modifier ' + (i + 1)" (click)="removeFormLine(gearForm.controls.mods,i)"><mat-icon>close</mat-icon></button></mat-form-field>}</div><mat-form-field appearance="outline"><mat-label>Notes</mat-label><textarea matInput rows="2" formControlName="notes"></textarea></mat-form-field><div class="editor-actions"><button mat-button type="button" (click)="closeEditor()">Cancel</button><button mat-flat-button type="submit" [disabled]="gearForm.invalid">Save item</button></div></form>
            } @else if (state.kind === 'skill') {
              <form [formGroup]="skillForm" (ngSubmit)="saveSkill()"><mat-form-field appearance="outline"><mat-label>Active skill</mat-label><input matInput formControlName="activeSkill" required></mat-form-field><div class="form-array-head"><span>Support gems</span><button mat-button type="button" (click)="addFormLine(skillForm.controls.supports)">Add support</button></div><div formArrayName="supports">@for (control of skillForm.controls.supports.controls; track $index; let i = $index) {<mat-form-field appearance="outline"><mat-label>Support {{i + 1}}</mat-label><input matInput [formControlName]="i"><button mat-icon-button matSuffix type="button" [attr.aria-label]="'Remove support ' + (i + 1)" (click)="removeFormLine(skillForm.controls.supports,i)"><mat-icon>close</mat-icon></button></mat-form-field>}</div><mat-form-field appearance="outline"><mat-label>Notes</mat-label><textarea matInput rows="2" formControlName="notes"></textarea></mat-form-field><div class="editor-actions"><button mat-button type="button" (click)="closeEditor()">Cancel</button><button mat-flat-button type="submit" [disabled]="skillForm.invalid">Save group</button></div></form>
            } @else {
              <form [formGroup]="milestoneForm" (ngSubmit)="saveMilestone()"><mat-form-field appearance="outline"><mat-label>Level</mat-label><input matInput type="number" min="1" max="100" formControlName="level" required></mat-form-field><mat-form-field appearance="outline"><mat-label>Milestone</mat-label><input matInput formControlName="title" required></mat-form-field><mat-checkbox formControlName="completed">Already completed</mat-checkbox><mat-form-field appearance="outline"><mat-label>Notes</mat-label><textarea matInput rows="2" formControlName="notes"></textarea></mat-form-field><div class="editor-actions"><button mat-button type="button" (click)="closeEditor()">Cancel</button><button mat-flat-button type="submit" [disabled]="milestoneForm.invalid">Save milestone</button></div></form>
            }
          </section>
        </div>
      }
    </div>
  `,
  styleUrl: './build-page.scss',
})
export class BuildPageComponent {
  private readonly store = inject(TrackerStoreService);
  readonly character = computed(() => this.store.activeCharacter());
  readonly phases: readonly BuildPhase[] = ['current', 'planned'];
  readonly gearSlots = GEAR_SLOTS;
  readonly editor = signal<{kind:'gear'|'skill'|'milestone'; phase:BuildPhase; id:string|null; title:string}|null>(null);
  readonly gearForm: GearForm = this.newGearForm();
  readonly skillForm: SkillForm = this.newSkillForm();
  readonly milestoneForm: MilestoneForm = this.newMilestoneForm();

  build(phase: BuildPhase): CharacterBuild { return this.character()?.[phase === 'current' ? 'currentBuild' : 'plannedBuild'] ?? {name:'',notes:'',gear:[],skillGroups:[],passiveMilestones:[]}; }
  phaseLabel(phase: BuildPhase): string { return phase === 'current' ? 'Current' : 'Planned'; }
  slotLabel(slot: GearSlot): string { return ({weapon:'Weapon',offhand:'Off hand',helmet:'Helmet','body-armour':'Body armour',gloves:'Gloves',boots:'Boots',belt:'Belt',amulet:'Amulet','ring-1':'Ring 1','ring-2':'Ring 2'} satisfies Record<GearSlot,string>)[slot]; }
  inputValue(event: Event): string { return (event.target as HTMLInputElement | HTMLTextAreaElement).value; }
  patchBuild(phase: BuildPhase, patch: Partial<CharacterBuild>): void { const c=this.character(); if(c) this.store.setBuild(c.id,phase,{...this.build(phase),...patch}); }
  addGear(phase:BuildPhase):void { this.gearForm.reset({id:this.id(),slot:'weapon',itemName:'',baseType:'',notes:''});this.resetLines(this.gearForm.controls.mods,[]);this.editor.set({kind:'gear',phase,id:null,title:'Add equipment'}); }
  editGear(phase:BuildPhase,item:GearEntry):void { this.gearForm.reset({id:item.id,slot:item.slot,itemName:item.itemName,baseType:item.baseType,notes:item.notes});this.resetLines(this.gearForm.controls.mods,item.mods);this.editor.set({kind:'gear',phase,id:item.id,title:'Edit equipment'}); }
  saveGear():void { const e=this.editor();if(!e||e.kind!=='gear'||this.gearForm.invalid)return;const v=this.gearForm.getRawValue();const item:GearEntry={...v,mods:this.clean(this.gearForm.controls.mods.getRawValue())};const list=this.build(e.phase).gear;this.patchBuild(e.phase,{gear:e.id?list.map(x=>x.id===e.id?item:x):[...list,item]});this.closeEditor(); }
  removeGear(phase:BuildPhase,id:string):void {this.patchBuild(phase,{gear:this.build(phase).gear.filter(x=>x.id!==id)});}
  addSkill(phase:BuildPhase):void {this.skillForm.reset({id:this.id(),activeSkill:'',notes:''});this.resetLines(this.skillForm.controls.supports,[]);this.editor.set({kind:'skill',phase,id:null,title:'Add skill group'});}
  editSkill(phase:BuildPhase,item:SkillGroup):void {this.skillForm.reset({id:item.id,activeSkill:item.activeSkill,notes:item.notes});this.resetLines(this.skillForm.controls.supports,item.supports);this.editor.set({kind:'skill',phase,id:item.id,title:'Edit skill group'});}
  saveSkill():void {const e=this.editor();if(!e||e.kind!=='skill'||this.skillForm.invalid)return;const v=this.skillForm.getRawValue();const item:SkillGroup={...v,supports:this.clean(this.skillForm.controls.supports.getRawValue())};const list=this.build(e.phase).skillGroups;this.patchBuild(e.phase,{skillGroups:e.id?list.map(x=>x.id===e.id?item:x):[...list,item]});this.closeEditor();}
  removeSkill(phase:BuildPhase,id:string):void {this.patchBuild(phase,{skillGroups:this.build(phase).skillGroups.filter(x=>x.id!==id)});}
  addMilestone(phase:BuildPhase):void {this.milestoneForm.reset({id:this.id(),level:1,title:'',completed:false,notes:''});this.editor.set({kind:'milestone',phase,id:null,title:'Add passive milestone'});}
  editMilestone(phase:BuildPhase,item:PassiveMilestone):void {this.milestoneForm.reset(item);this.editor.set({kind:'milestone',phase,id:item.id,title:'Edit passive milestone'});}
  saveMilestone():void {const e=this.editor();if(!e||e.kind!=='milestone'||this.milestoneForm.invalid)return;const item=this.milestoneForm.getRawValue();const list=this.build(e.phase).passiveMilestones;this.patchBuild(e.phase,{passiveMilestones:e.id?list.map(x=>x.id===e.id?item:x):[...list,item]});this.closeEditor();}
  toggleMilestone(phase:BuildPhase,item:PassiveMilestone):void {this.patchBuild(phase,{passiveMilestones:this.build(phase).passiveMilestones.map(x=>x.id===item.id?{...x,completed:!x.completed}:x)});}
  removeMilestone(phase:BuildPhase,id:string):void {this.patchBuild(phase,{passiveMilestones:this.build(phase).passiveMilestones.filter(x=>x.id!==id)});}
  isGearDifferent(phase:BuildPhase,item:GearEntry):boolean {const other=this.build(phase==='current'?'planned':'current').gear.find(x=>x.slot===item.slot);return phase==='planned'&&!!other&&(other.itemName!==item.itemName||other.baseType!==item.baseType||other.mods.length!==item.mods.length||other.mods.some((mod,index)=>mod!==item.mods[index])||other.notes!==item.notes); }
  isSkillDifferent(phase:BuildPhase,item:SkillGroup):boolean {const old=this.build(phase==='planned'?'current':'planned').skillGroups.find(x=>x.id===item.id||x.activeSkill===item.activeSkill);return !!old&&(old.activeSkill!==item.activeSkill||old.supports.join('\0')!==item.supports.join('\0')||old.notes!==item.notes);}
  isMilestoneDifferent(phase:BuildPhase,item:PassiveMilestone):boolean {const old=this.build(phase==='planned'?'current':'planned').passiveMilestones.find(x=>x.level===item.level);return !!old&&(old.title!==item.title||old.completed!==item.completed||old.notes!==item.notes);}
  closeEditor():void {this.editor.set(null);}
  addFormLine(array:FormArray<FormControl<string>>):void {array.push(new FormControl('',{nonNullable:true}));}
  removeFormLine(array:FormArray<FormControl<string>>,index:number):void {array.removeAt(index);}
  private resetLines(array:FormArray<FormControl<string>>,values:readonly string[]):void {array.clear();for(const value of values)array.push(new FormControl(value,{nonNullable:true}));}
  private clean(values:readonly string[]):string[]{return values.map(x=>x.trim()).filter(Boolean);}
  private id():string{return globalThis.crypto?.randomUUID?.()??`build-${Date.now()}-${Math.random().toString(36).slice(2)}`;}
  private newGearForm():GearForm{return new FormGroup({id:new FormControl('',{nonNullable:true}),slot:new FormControl<GearSlot>('weapon',{nonNullable:true,validators:[Validators.required]}),itemName:new FormControl('',{nonNullable:true,validators:[Validators.required]}),baseType:new FormControl('',{nonNullable:true}),mods:new FormArray<FormControl<string>>([]),notes:new FormControl('',{nonNullable:true})});}
  private newSkillForm():SkillForm{return new FormGroup({id:new FormControl('',{nonNullable:true}),activeSkill:new FormControl('',{nonNullable:true,validators:[Validators.required]}),supports:new FormArray<FormControl<string>>([]),notes:new FormControl('',{nonNullable:true})});}
  private newMilestoneForm():MilestoneForm{return new FormGroup({id:new FormControl('',{nonNullable:true}),level:new FormControl(1,{nonNullable:true,validators:[Validators.required,Validators.min(1),Validators.max(100)]}),title:new FormControl('',{nonNullable:true,validators:[Validators.required]}),completed:new FormControl(false,{nonNullable:true}),notes:new FormControl('',{nonNullable:true})});}
}
