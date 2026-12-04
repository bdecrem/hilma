import { render } from 'solid-js/web'
import { Gate } from './components/Gate.tsx'
import './styles/tokens.css'
import './styles/app.css'
import './styles/open.css'
import './styles/compare.css'
import './styles/account.css'
import './styles/project.css'
import './styles/workspace.css'
import './styles/shell.css'

render(() => <Gate />, document.getElementById('root')!)
