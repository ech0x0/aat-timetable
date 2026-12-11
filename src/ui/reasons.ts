import type { ReasonCode } from '../model/types'

/** Romanian explanation for each reason code, shown in the uncovered panel (childGap only as a warning). */
export const REASONS: Record<ReasonCode, string> = {
  blocked: 'Terapeutul are timp blocat în acest interval (roșu, pauză sau absență).',
  therapistOverlap: 'Terapeutul are deja o altă ședință în acest interval.',
  childOverlap: 'Copilul are deja o altă ședință în acest interval.',
  childUnavailable: 'Copilul nu este disponibil în acest interval.',
  incompatible: 'Niciun terapeut liber nu este compatibil cu copilul.',
  dailyCap: 'S-ar depăși limita zilnică de ore a terapeutului.',
  weeklyCap: 'S-ar depăși limita săptămânală de ore a terapeutului.',
  forbiddenGroup: 'Copiii din grup nu au voie să lucreze împreună.',
  childGap: 'Copilul are o pauză de peste 30 de minute între ședințe (avertisment, nu blochează).',
  noFreeSlot: 'Nu există niciun interval liber potrivit în săptămână.',
}
