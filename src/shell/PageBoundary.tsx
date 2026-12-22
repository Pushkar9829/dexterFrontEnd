// Catches a crash in one page so the shell (nav, header, other pages) keeps working. Keyed on the path by the
// shell, so moving to another page clears the error. Neither app had one: a crash used to blank the whole console.
import { Component, type ReactNode } from 'react'
import { Card, ErrorState } from '@/ds/ui'

type Props = { children: ReactNode }
type State = { error: Error | null }

export class PageBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('Page crashed:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <Card>
        <ErrorState
          message={`This page could not be shown (${this.state.error.message || 'unexpected error'}). Try again, or open another page from the menu.`}
          onRetry={() => this.setState({ error: null })}
        />
      </Card>
    )
  }
}
