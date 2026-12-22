// The list and record page of one finance register, by its key.
import { reg } from './registers'
import type { RegisterKey } from './registerPaths'
import RegisterList from './RegisterList'
import RegisterRecord from './RegisterRecord'

export const RegisterListPage = ({ k, report }: { k: RegisterKey; report?: boolean }) => <RegisterList cfg={reg(k)} report={report} />
export const RegisterRecordPage = ({ k }: { k: RegisterKey }) => <RegisterRecord cfg={reg(k)} />
