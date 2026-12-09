# D2 player state defect record

- **Custody day feedback advertises unusable AP.** At dawn, `advanceDay` in `src/core/TimeSystem.ts` computes the daily AP balance for an incarcerated player and the routine day event advertises it as spendable. `validateAction` rejects the same player as inactive. The contract treats action validation as authoritative. A targeted feedback correction and regression test are pending.
