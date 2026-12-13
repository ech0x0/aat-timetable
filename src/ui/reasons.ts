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
  groupNotApproved: 'Acești copii nu formează un grup aprobat, deci nu pot lucra împreună.',
  groupSplit: 'Grupul nu a încăput nicăieri împreună, așa că fiecare copil a primit o ședință separată.',
  childLongBlock: 'Ședințele lipite una de alta formează un bloc mai lung decât poate copilul să lucreze fără pauză (avertisment, nu blochează).',
  childDailyCap: 'Copilul ar depăși numărul maxim de ore pe zi stabilit pentru el.',
  childAbsent: 'Copilul este absent în această zi; ședința se mută în altă zi a săptămânii.',
  childGap: 'Copilul așteaptă peste 30 de minute între ședințe (avertisment, nu blochează).',
  childHours: 'Copilul are în săptămână mai puține ore decât ținta lui (avertisment, nu blochează).',
  childWait: 'Singurele intervale libere ar lăsa copilul să aștepte peste 30 de minute între ședințe; vizita trebuie să rămână continuă.',
  noFreeSlot: 'Nu există niciun interval liber potrivit în săptămână.',
  balance: 'Ședința a trecut la alt terapeut compatibil, la aceeași oră, ca orele să fie împărțite echilibrat.',
  makeRoom: 'Ședința a fost mutată ca să facă loc altui copil, care altfel ar fi așteptat peste 30 de minute.',
  balanceDay: 'Ședința a fost mutată în altă zi în care copilul vine oricum, ca zilele terapeutului să fie mai echilibrate.',
  shortenGap: 'Ședința a fost mutată lângă celelalte ședințe ale copilului, ca să nu aștepte mult între ele.',
  merged: 'Ședința a fost unită cu cea care urmează imediat, cu același copil și același terapeut, într-o singură ședință mai lungă.',
}

/** Two- or three-word tag for each reason code, shown as a chip before the full sentence. */
export const REASON_TAGS: Record<ReasonCode, string> = {
  blocked: 'Timp blocat',
  therapistOverlap: 'Terapeut ocupat',
  childOverlap: 'Copil ocupat',
  childUnavailable: 'Copil indisponibil',
  incompatible: 'Niciun terapeut compatibil',
  dailyCap: 'Limită zilnică',
  weeklyCap: 'Limită săptămânală',
  forbiddenGroup: 'Grup interzis',
  groupNotApproved: 'Grup neaprobat',
  groupSplit: 'Grup despărțit',
  childLongBlock: 'Bloc prea lung',
  childDailyCap: 'Maxim zilnic al copilului',
  childAbsent: 'Copil absent',
  childGap: 'Așteptare lungă',
  childHours: 'Sub ținta de ore',
  childWait: 'Așteptare prea lungă',
  noFreeSlot: 'Niciun interval liber',
  balance: 'Echilibrare',
  makeRoom: 'Loc făcut',
  balanceDay: 'Zi echilibrată',
  shortenGap: 'Așteptare scurtată',
  merged: 'Unită',
}

/** On a moved session, a warning code says what the move fixed, not what is wrong. */
export const MOVED_REASONS: Partial<Record<ReasonCode, string>> = {
  childLongBlock: 'Ședința a fost mutată sau scurtată ca blocul copilului să nu depășească durata maximă fără pauză.',
  childHours: 'Ședința a fost prelungită ca copilul să se apropie de ținta lui de ore pe săptămână.',
}
