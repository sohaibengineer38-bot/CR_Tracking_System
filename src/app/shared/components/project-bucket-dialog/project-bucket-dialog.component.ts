import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { ProjectBucket } from '../../../core/models/project.model';

export interface ProjectBucketDialogData {
  mode: 'create' | 'edit';
  project?: ProjectBucket;
}

export interface ProjectBucketDialogResult {
  name: string;
  code: string;
  description: string;
}

@Component({
  selector: 'app-project-bucket-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
  ],
  template: `
    <div class="bucket-dialog">
      <div class="dialog-header">
        <div class="icon-wrap">
          <mat-icon>{{ data.mode === 'edit' ? 'edit' : 'create_new_folder' }}</mat-icon>
        </div>
        <div>
          <h2>{{ data.mode === 'edit' ? 'Edit Project Bucket' : 'Create New Project' }}</h2>
          <p>Projects act as separate tabs that group related Change Requests (CRs).</p>
        </div>
      </div>

      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-dialog-content class="dialog-body">
          <div class="row-2">
            <mat-form-field appearance="outline">
              <mat-label>Project Name</mat-label>
              <input
                matInput
                formControlName="name"
                placeholder="e.g. PTML, ONIC, XYZ"
                (input)="autoSuggestCode()"
              />
              @if (form.controls.name.touched && form.controls.name.hasError('required')) {
                <mat-error>Project name is required</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Short Code (CR Prefix)</mat-label>
              <input matInput formControlName="code" placeholder="e.g. PTML" />
              @if (form.controls.code.touched && form.controls.code.hasError('required')) {
                <mat-error>Code is required</mat-error>
              }
            </mat-form-field>
          </div>

          <mat-form-field appearance="outline" class="full-width">
            <mat-label>Description (Optional)</mat-label>
            <textarea
              matInput
              rows="2"
              formControlName="description"
              placeholder="Client, program, or system scope for CRs under this project..."
            ></textarea>
          </mat-form-field>
        </mat-dialog-content>

        <mat-dialog-actions align="end" class="dialog-actions">
          <button mat-stroked-button type="button" (click)="dialogRef.close()">Cancel</button>
          <button mat-flat-button color="primary" type="submit">
            {{ data.mode === 'edit' ? 'Save Project' : 'Create Project Tab' }}
          </button>
        </mat-dialog-actions>
      </form>
    </div>
  `,
  styles: [
    `
      .bucket-dialog {
        width: 460px;
        max-width: 92vw;
      }

      .dialog-header {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 16px 20px 10px;
        border-bottom: 1px solid var(--border);
        background: var(--surface-subtle);

        h2 {
          margin: 0;
          font-size: 16px;
          font-weight: 700;
          color: var(--text-primary);
        }

        p {
          margin: 2px 0 0;
          font-size: 12px;
          color: var(--text-muted);
        }
      }

      .icon-wrap {
        width: 36px;
        height: 36px;
        border-radius: 8px;
        background: var(--brand-soft);
        color: var(--brand);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .dialog-body {
        padding-top: 16px !important;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .row-2 {
        display: grid;
        grid-template-columns: 1.4fr 1fr;
        gap: 10px;
      }

      .full-width {
        width: 100%;
      }

      .dialog-actions {
        padding: 8px 20px 16px;
        gap: 8px;
      }
    `,
  ],
})
export class ProjectBucketDialogComponent {
  protected readonly dialogRef = inject(
    MatDialogRef<ProjectBucketDialogComponent, ProjectBucketDialogResult>
  );
  protected readonly data = inject<ProjectBucketDialogData>(MAT_DIALOG_DATA);
  private readonly fb = inject(FormBuilder);

  private codeManuallyEdited = this.data.mode === 'edit';

  protected readonly form = this.fb.group({
    name: [
      this.data.project?.name ?? '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(60)],
    ],
    code: [
      this.data.project?.code ?? '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(12)],
    ],
    description: [this.data.project?.description ?? '', [Validators.maxLength(240)]],
  });

  constructor() {
    this.form.controls.code.valueChanges.subscribe(() => {
      if (this.form.controls.code.dirty) {
        this.codeManuallyEdited = true;
      }
    });
  }

  protected autoSuggestCode(): void {
    if (this.codeManuallyEdited) return;
    const name = this.form.controls.name.value ?? '';
    const suggested = name
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 6)
      .toUpperCase();
    this.form.controls.code.setValue(suggested, { emitEvent: false });
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    this.dialogRef.close({
      name: (raw.name ?? '').trim(),
      code: (raw.code ?? '').trim().toUpperCase(),
      description: (raw.description ?? '').trim(),
    });
  }
}
