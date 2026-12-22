// Number to words converter for INR
export function amountInWords(val: number | string): string {
  const num = typeof val === 'string' ? Number(val.replace(/,/g, '')) : val
  if (isNaN(num) || num <= 0) return 'Zero Rupees Only'

  const a = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ]
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

  const convertGroup = (n: number): string => {
    if (n === 0) return ''
    if (n < 20) return a[n] + ' '
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : '') + ' '
    return a[Math.floor(n / 100)] + ' Hundred ' + (n % 100 !== 0 ? 'and ' + convertGroup(n % 100) : '')
  }

  const intPart = Math.floor(num)
  const crores = Math.floor(intPart / 10000000)
  const lakhs = Math.floor((intPart % 10000000) / 100000)
  const thousands = Math.floor((intPart % 100000) / 1000)
  const remaining = intPart % 1000

  let res = ''
  if (crores > 0) res += convertGroup(crores) + 'Crore '
  if (lakhs > 0) res += convertGroup(lakhs) + 'Lakh '
  if (thousands > 0) res += convertGroup(thousands) + 'Thousand '
  if (remaining > 0) res += convertGroup(remaining)

  return (res.trim() || 'Zero') + ' Rupees Only'
}
