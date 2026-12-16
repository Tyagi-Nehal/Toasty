function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

export const currentExcom = [
  { name: 'Sarvajit', role: 'President' },
  { name: 'Faizaan', role: 'VPE' },
  { name: 'Aman', role: 'Ass. VPE' },
  { name: 'Anish', role: 'Ass. VPE' },
  { name: 'Ahana', role: 'VPPR' },
  { name: 'Ruhaani', role: 'Ass. VPPR' },
  { name: 'Swetha', role: 'Ass. VPPR' },
  { name: 'Nick', role: 'VPM' },
  { name: 'Chozhan', role: 'Secretary' },
  { name: 'Advik', role: 'Treasurer' },
  { name: 'Durva', role: 'SAA' },
].map((member) => ({ id: slugify(`${member.name}-${member.role}`), ...member }))
