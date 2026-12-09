const dischargeImportPrefix = 'Historical discharge transcription, unverified. The date is the source document date, not a confirmed first dose. '
const feedingImportPrefix = 'Unverified transcription of the filled diet table. '

export function displayInstructions(instructions: string | null | undefined): string {
  if (!instructions) return ''
  if (instructions.startsWith(dischargeImportPrefix)) {
    return 'Discharge summary. The date shown is the document date. ' + instructions.slice(dischargeImportPrefix.length)
  }
  if (instructions.startsWith(feedingImportPrefix)) {
    return instructions.slice(feedingImportPrefix.length)
  }
  return instructions
}
