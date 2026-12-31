'use client';

import { useState } from 'react';
import ModalShell, { ModalHeader, ModalFooter } from '@/components/ModalShell';
import { Button, Checkbox, Field, Input, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useI18n } from '@/lib/i18n';

export interface CopyBoardSource {
    id: string;
    name: string;
    description?: string | null;
    background_color?: string | null;
    background_image_url?: string | null;
}

export interface CopyBoardResult {
    id: string;
    name?: string;
    slug?: string;
    project_id?: string | null;
}

export default function CopyBoardModal({
    board,
    onClose,
    onCopied,
}: {
    board: CopyBoardSource;
    onClose: () => void;
    onCopied: (copied: CopyBoardResult) => void;
}) {
    const { t } = useI18n();
    const m = t.projects.boards;
    const [name, setName] = useState(m.copyOf.replace('{name}', board.name));
    const [description, setDescription] = useState(board.description ?? '');
    const [nameError, setNameError] = useState('');
    const [cards, setCards] = useState<'all' | 'open'>('all');
    const [createProject, setCreateProject] = useState(false);
    const [projectName, setProjectName] = useState(m.copyOf.replace('{name}', board.name));
    const [projectCode, setProjectCode] = useState('');
    const [resetStatus, setResetStatus] = useState(true);
    const [copyBackgroundColor, setCopyBackgroundColor] = useState(Boolean(board.background_color));
    const [copyBackgroundImage, setCopyBackgroundImage] = useState(false);
    const [saving, setSaving] = useState(false);

    const submit = async () => {
        if (!name.trim()) {
            setNameError(m.nameRequired);
            return;
        }
        setSaving(true);
        try {
            const copied = (await api.copyBoard(board.id, {
                name: name.trim(),
                ...(description.trim() ? { description: description.trim() } : { description: '' }),
                cards,
                createProject,
                ...(createProject ? { projectName: projectName.trim() || name.trim() } : {}),
                ...(createProject && projectCode.trim() ? { projectCode: projectCode.trim() } : {}),
                resetStatus,
                copyBackgroundColor: Boolean(board.background_color) && copyBackgroundColor,
                copyBackgroundImage: Boolean(board.background_image_url) && copyBackgroundImage,
            })) as CopyBoardResult;
            toast.success(m.copied);
            onCopied(copied);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : m.copyFailed);
        } finally {
            setSaving(false);
        }
    };

    return (
        <ModalShell onBackdropClick={onClose}>
            <ModalHeader title={m.copyBoard} onClose={onClose} />
            <div className="space-y-4 p-3 md:p-4">
                <Field label={m.name} required htmlFor="copy-board-name" error={nameError}>
                    <Input
                        id="copy-board-name"
                        value={name}
                        onChange={(event) => {
                            setName(event.target.value);
                            setNameError('');
                        }}
                        autoFocus
                    />
                </Field>
                <Field label={m.description} htmlFor="copy-board-description">
                    <Textarea
                        id="copy-board-description"
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                    />
                </Field>

                <fieldset className="space-y-2">
                    <legend className="text-xs font-medium text-gray-600">{m.copyCards}</legend>
                    <Radio
                        name="copy-cards"
                        checked={cards === 'all'}
                        onChange={() => setCards('all')}
                        label={m.copyCardsAll}
                    />
                    <Radio
                        name="copy-cards"
                        checked={cards === 'open'}
                        onChange={() => setCards('open')}
                        label={m.copyCardsOpen}
                    />
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-xs font-medium text-gray-600">{m.copyProject}</legend>
                    <Radio
                        name="copy-project"
                        checked={!createProject}
                        onChange={() => setCreateProject(false)}
                        label={m.copyProjectKeep}
                    />
                    <Radio
                        name="copy-project"
                        checked={createProject}
                        onChange={() => setCreateProject(true)}
                        label={m.copyProjectCreate}
                    />
                    {createProject ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field label={m.copyProjectName} htmlFor="copy-project-name">
                                <Input
                                    id="copy-project-name"
                                    value={projectName}
                                    onChange={(event) => setProjectName(event.target.value)}
                                />
                            </Field>
                            <Field label={m.copyProjectCode} htmlFor="copy-project-code">
                                <Input
                                    id="copy-project-code"
                                    value={projectCode}
                                    onChange={(event) => setProjectCode(event.target.value)}
                                />
                            </Field>
                        </div>
                    ) : null}
                </fieldset>

                <label className="flex min-h-touch items-start gap-2 text-sm text-gray-700">
                    <Checkbox
                        checked={resetStatus}
                        onChange={(event) => setResetStatus(event.target.checked)}
                    />
                    <span>{m.copyResetStatus}</span>
                </label>
                {board.background_color ? (
                    <label className="flex min-h-touch items-start gap-2 text-sm text-gray-700">
                        <Checkbox
                            checked={copyBackgroundColor}
                            onChange={(event) => setCopyBackgroundColor(event.target.checked)}
                        />
                        <span>{m.copyBackgroundColor}</span>
                    </label>
                ) : null}
                {board.background_image_url ? (
                    <label className="flex min-h-touch items-start gap-2 text-sm text-gray-700">
                        <Checkbox
                            checked={copyBackgroundImage}
                            onChange={(event) => setCopyBackgroundImage(event.target.checked)}
                        />
                        <span>{m.copyBackgroundImage}</span>
                    </label>
                ) : null}
            </div>
            <ModalFooter>
                <Button variant="secondary" onClick={onClose}>
                    {t.common.cancel}
                </Button>
                <Button onClick={() => void submit()} disabled={saving}>
                    {m.copySubmit}
                </Button>
            </ModalFooter>
        </ModalShell>
    );
}

function Radio({
    name,
    checked,
    onChange,
    label,
}: {
    name: string;
    checked: boolean;
    onChange: () => void;
    label: string;
}) {
    return (
        <label className="flex min-h-touch items-start gap-2 text-sm text-gray-700">
            <input
                type="radio"
                name={name}
                checked={checked}
                onChange={onChange}
                className="mt-0.5 h-4 w-4 border-gray-300 text-primary focus:ring-2 focus:ring-primary/20"
            />
            <span>{label}</span>
        </label>
    );
}
