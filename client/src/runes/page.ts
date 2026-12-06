import '../pages/pages.css';
import './runes.css';
import { injectWebMetrics } from '../analytics/web-metrics';
import { bindRuneSearch } from './search';

if (typeof document !== 'undefined' && document.body?.dataset.page === 'runes') {
  bindRuneSearch();
  injectWebMetrics();
}
