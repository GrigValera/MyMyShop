import styles from './ToggleSwitch.module.css';

export default function ToggleSwitch({ checked, onChange, labelLeft, labelRight, accessibleLabel, leftName, rightName }) {
  return (
    <div className={styles.options} role="group" aria-label={accessibleLabel}>
      <button type="button" aria-label={leftName} aria-pressed={!checked} disabled={!checked} onClick={() => onChange(false)}>
        {labelLeft}
      </button>
      <button type="button" aria-label={rightName} aria-pressed={checked} disabled={checked} onClick={() => onChange(true)}>
        {labelRight}
      </button>
    </div>
  );
}
