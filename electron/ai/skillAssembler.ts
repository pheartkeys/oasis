import fs from 'node:fs';
import path from 'node:path';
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
}

/**
 * Dynamically loads `skills/oasis-trip-orchestrator/SKILL.md` and appends ONLY the
 * trait & partner overlay markdown modules matching `tripDna.activeTraits` and
 * `tripDna.partnerOverlays`, leaving inactive modules unloaded.
 */
export function assembleOasisSkillPrompt(
  tripDna: TripDnaState,
  skillsRoot = path.resolve(process.cwd(), 'skills/oasis-trip-orchestrator'),
): AssembledSkillBundle {
  const sections: string[] = [];
  const loadedModules: string[] = [];

  const corePath = path.join(skillsRoot, 'SKILL.md');
  if (fs.existsSync(corePath)) {
    sections.push(fs.readFileSync(corePath, 'utf8'));
    loadedModules.push('SKILL.md');
  }

  const activeTraitFiles = new Set<string>();
  for (const trait of tripDna.activeTraits) {
    const rel = TRAIT_MODULE_MAP[trait];
    if (rel && !activeTraitFiles.has(rel)) {
      activeTraitFiles.add(rel);
      const full = path.join(skillsRoot, rel);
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
        const full = path.join(skillsRoot, rel);
        if (fs.existsSync(full)) {
          sections.push(
            `\n\n---\n<!-- Loaded Partner Overlay: ${rel} (${overlay.overlayId} / ${overlay.memberTier}) -->\n\n${fs.readFileSync(full, 'utf8')}`,
          );
          loadedModules.push(rel);
        }
      }
    }
  }

  const allOptionalModules = [
    ...Object.values(TRAIT_MODULE_MAP),
    ...Object.values(PARTNER_MODULE_MAP).flat(),
  ];
  const uniqueOptional = Array.from(new Set(allOptionalModules));
  const unloadedModules = uniqueOptional.filter((m) => !loadedModules.includes(m));

  const assembledPrompt = sections.join('');
  return {
    loadedModules,
    unloadedModules,
    assembledPrompt,
    tokenEstimate: Math.ceil(assembledPrompt.length / 4),
  };
}
