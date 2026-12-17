import { useMasterOptions } from '~/lib/masters'

// Banks for the searchable bank pickers (account requests, security deposit, security cheques).
// Public & private sector, small finance and the larger co-operative / payments banks seen on Dexter sites.
export const BANKS = [
  'State Bank of India', 'Punjab National Bank', 'Bank of Baroda', 'Canara Bank', 'Union Bank of India', 'Bank of India',
  'Indian Bank', 'Central Bank of India', 'Indian Overseas Bank', 'UCO Bank', 'Bank of Maharashtra', 'Punjab & Sind Bank',
  'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank', 'IndusInd Bank', 'Yes Bank', 'IDFC FIRST Bank', 'IDBI Bank',
  'Federal Bank', 'South Indian Bank', 'Karur Vysya Bank', 'Karnataka Bank', 'City Union Bank', 'Tamilnad Mercantile Bank',
  'RBL Bank', 'Bandhan Bank', 'CSB Bank', 'DCB Bank', 'Dhanlaxmi Bank', 'Jammu & Kashmir Bank', 'Nainital Bank',
  'AU Small Finance Bank', 'Equitas Small Finance Bank', 'Ujjivan Small Finance Bank', 'Jana Small Finance Bank',
  'Suryoday Small Finance Bank', 'ESAF Small Finance Bank', 'Utkarsh Small Finance Bank', 'Capital Small Finance Bank',
  'Fincare Small Finance Bank', 'North East Small Finance Bank', 'Shivalik Small Finance Bank', 'Unity Small Finance Bank',
  'India Post Payments Bank', 'Airtel Payments Bank', 'Fino Payments Bank', 'Paytm Payments Bank', 'Jio Payments Bank',
  'Saraswat Co-operative Bank', 'Cosmos Co-operative Bank', 'SVC Co-operative Bank', 'Abhyudaya Co-operative Bank',
  'TJSB Sahakari Bank', 'Baroda U.P. Bank', 'Aryavart Bank', 'Prathama U.P. Gramin Bank', 'Rajasthan Marudhara Gramin Bank',
  'Baroda Rajasthan Kshetriya Gramin Bank', 'Madhya Pradesh Gramin Bank', 'Madhyanchal Gramin Bank', 'Chhattisgarh Rajya Gramin Bank',
  'Dakshin Bihar Gramin Bank', 'Uttar Bihar Gramin Bank', 'Sarva Haryana Gramin Bank', 'Punjab Gramin Bank', 'Uttarakhand Gramin Bank',
  'Himachal Pradesh Gramin Bank', 'Jharkhand Rajya Gramin Bank', 'Odisha Gramya Bank', 'Paschim Banga Gramin Bank',
  'Maharashtra Gramin Bank', 'Vidharbha Konkan Gramin Bank', 'Baroda Gujarat Gramin Bank', 'Saurashtra Gramin Bank',
  'Kerala Gramin Bank', 'Karnataka Gramin Bank', 'Tamil Nadu Grama Bank', 'Andhra Pradesh Grameena Vikas Bank', 'Telangana Grameena Bank',
  'Standard Chartered Bank', 'HSBC', 'Citibank', 'DBS Bank India', 'Deutsche Bank',
]

/** Bank picker list = the admin-editable 'banks' master (Masters › Banks); BANKS while it has no active value / offline. */
export function useBanks(): string[] {
  const { options } = useMasterOptions('banks', { fallback: BANKS })
  const active = options.filter((o) => !o.inactive).map((o) => o.value)
  return active.length ? active : BANKS
}
