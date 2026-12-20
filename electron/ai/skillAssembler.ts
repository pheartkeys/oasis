import fs from 'node:fs';
import path from 'node:path';
import type { ContextSliceMode } from '../../src/intelligence/objectiveMatrix';
import { getArchetypeProfile } from '../../src/intelligence/archetypeRegistry';
import type { UserArchetypeId } from '../../src/types/archetypes';
import type { TripDnaState, TripTrait } from '../../src/types/oasis';

export const TRAIT_MODULE_MAP: Record<TripTrait, string> = {
  vacation_ownership: 'traits/vacation-ownership-timeshare.md',
  points_loyalty: 'traits/points-loyalty-effective-cost.md',
  group_mediation: 'traits/multi-origin-group-mediation.md',
  bleisure_corporate: 'traits/bleisure-and-corporate.md',
  accessibility_care_family: 'traits/accessibility-care-and-family.md',
  pets_cargo_gear: 'traits/pets-cargo-and-gear.md',
  hard_anchor_crisis: 'traits/hard-anchor-and-crisis-triage.md',
  advisor_pro: 'traits/advisor-pro-and-b2b.md',
};

export const PARTNER_MODULE_MAP: Record<string, string[]> = {
  'partner:mvc_abound': [
    'partners/partner-overlay-spec.md',
    'partners/marriott-vacation-club-abound.md',
  ],
};

export interface AssembledSkillBundle {
  loadedModules: string[];
  unloadedModules: string[];
  assembledPrompt: string;
  tokenEstimate: number;
  contextSlice: ContextSliceMode;
}

/**
 * Resolves the `skills/oasis-trip-orchestrator` directory across dev workspaces,
 * Vitest runs, and packaged macOS/Windows/Linux `Oasis.app` bundles where skills
 * live outside read-only `app.asar` in `process.resourcesPath`.
 */
export function resolveSkillsRoot(
  explicitRoot?: string,
  options?: { isPackaged?: boolean; resourcesPath?: string; cwd?: string },
): string {
  const resourcesPath =
    options?.resourcesPath ??
    (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const cwd = options?.cwd ?? process.cwd();
  const resourcesCandidate = resourcesPath
    ? path.join(resourcesPath, 'skills/oasis-trip-orchestrator')
    : null;
  const cwdCandidate = path.resolve(cwd, 'skills/oasis-trip-orchestrator');

  if (explicitRoot && fs.existsSync(explicitRoot)) {
    return explicitRoot;
  }
  if (options?.isPackaged && resourcesCandidate && fs.existsSync(resourcesCandidate)) {
    return resourcesCandidate;
  }
  if (fs.existsSync(cwdCandidate)) {
    return cwdCandidate;
  }
  if (resourcesCandidate && fs.existsSync(resourcesCandidate)) {
    return resourcesCandidate;
  }
  return explicitRoot ?? resourcesCandidate ?? cwdCandidate;
}

/**
 * Dynamically loads `skills/oasis-trip-orchestrator/SKILL.md` and appends ONLY the
 * trait & partner overlay markdown modules matching `tripDna.activeTraits` and
 * `tripDna.partnerOverlays`, leaving inactive modules unloaded.
 * Respects Tier 0/X/Y/Z `contextSlice` budgets (`schema_only` / `compact_hud` / `full_skill_and_traits`).
 */
export function assembleOasisSkillPrompt(
  tripDna: TripDnaState,
  skillsRoot = resolveSkillsRoot(),
  contextSlice: ContextSliceMode = 'full_skill_and_traits',
  archetypeId?: UserArchetypeId,
): AssembledSkillBundle {
  const effectiveSkillsRoot = resolveSkillsRoot(skillsRoot);
  const archetypeHeader = archetypeId
    ? `<!-- Archetype Framing: ${getArchetypeProfile(archetypeId).label} (${getArchetypeProfile(archetypeId).privacyBoundary}) -->\n`
    : '';
  const allOptionalModules = [
    ...Object.values(TRAIT_MODULE_MAP),
    ...Object.values(PARTNER_MODULE_MAP).flat(),
  ];
  const uniqueOptional = Array.from(new Set(allOptionalModules));

  if (contextSlice === 'none') {
    return {
      loadedModules: [],
      unloadedModules: ['SKILL.md', ...uniqueOptional],
      assembledPrompt: '',
      tokenEstimate: 0,
      contextSlice,
    };
  }

  if (contextSlice === 'schema_only') {
    const schemaHeader =
      'Oasis Tier X Structured Extractor: Return strict JSON conforming to the target schema. Omit conversational prose and chat history.';
    return {
      loadedModules: ['schema_only_contract'],
      unloadedModules: ['SKILL.md', ...uniqueOptional],
      assembledPrompt: schemaHeader,
      tokenEstimate: Math.ceil(schemaHeader.length / 4),
      contextSlice,
    };
  }

  if (contextSlice === 'compact_hud') {
    const compact = [
      'Oasis Tier Y Fast Intent Contract (<=1200 tokens):',
      `velocityMode=${tripDna.velocityMode}; scarcityAnchor=${tripDna.scarcityAnchor};`,
      `activeTraits=[${tripDna.activeTraits.join(', ')}];`,
      `goals=[${tripDna.tripConstitution.goals.join(', ')}]; pace=${tripDna.tripConstitution.pace};`,
    ].join(' ');
    return {
      loadedModules: ['compact_hud_summary'],
      unloadedModules: uniqueOptional,
      assembledPrompt: compact,
      tokenEstimate: Math.min(1200, Math.ceil(compact.length / 4)),
      contextSlice,
    };
  }

  const sections: string[] = [];
  const loadedModules: string[] = [];

  const corePath = path.join(effectiveSkillsRoot, 'SKILL.md');
  if (fs.existsSync(corePath)) {
    sections.push(fs.readFileSync(corePath, 'utf8'));
    loadedModules.push('SKILL.md');
  }

  const activeTraitFiles = new Set<string>();
  for (const trait of tripDna.activeTraits) {
    const rel = TRAIT_MODULE_MAP[trait];
    if (rel && !activeTraitFiles.has(rel)) {
      activeTraitFiles.add(rel);
      const full = path.join(effectiveSkillsRoot, rel);
      if (fs.existsSync(full)) {
        sections.push(`\n\n---\n<!-- Loaded Trait Module: ${rel} -->\n\n${fs.readFileSync(full, 'utf8')}`);
        loadedModules.push(rel);
      }
    }
  }

  const activePartnerFiles = new Set<string>();
  for (const overlay of tripDna.partnerOverlays ?? []) {
    const rels = PARTNER_MODULE_MAP[overlay.overlayId] ?? [];
    for (const rel of rels) {
      if (!activePartnerFiles.has(rel)) {
        activePartnerFiles.add(rel);
        const full = path.join(effectiveSkillsRoot, rel);
        if (fs.existsSync(full)) {
          sections.push(
            `\n\n---\n<!-- Loaded Partner Overlay: ${rel} (${overlay.overlayId} / ${overlay.memberTier}) -->\n\n${fs.readFileSync(full, 'utf8')}`,
          );
          loadedModules.push(rel);
        }
      }
    }
  }

  const unloadedModules = uniqueOptional.filter((m) => !loadedModules.includes(m));

  const assembledPrompt = `${archetypeHeader}${sections.join('')}`;
  return {
    loadedModules,
    unloadedModules,
    assembledPrompt,
    tokenEstimate: Math.ceil(assembledPrompt.length / 4),
    contextSlice,
  };
}
