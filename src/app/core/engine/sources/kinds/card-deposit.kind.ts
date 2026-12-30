import { MasterEntry } from '../../../models/master-data.models';
import { MasterDataService } from '../../../services/master-data.service';
import { StatOption, StatSourceKind, fixedOption } from '../stat-source';

/**
 * Card "Deposit" (EquipCardTable.CardCollectAttr): cards stored in the card album. MVP cards of one set (`group`)
 * share their bonuses: a deposited card uses its own or another one of the set, and each bonus is used once.
 * The pick's amount is the card id whose bonus is used; 0 is the card's own.
 */
export class CardDepositKind implements StatSourceKind {
  readonly key = 'cardDeposit';
  readonly label = 'Card deposit';
  readonly hint = 'Cards stored in the card album. An MVP card can use the bonus of another card in its set; each bonus counts once.';

  async options(data: MasterDataService): Promise<StatOption[]> {
    const deposit = await data.load<MasterEntry[]>('card-deposit.json');
    return deposit.map((e) => {
      const option = fixedOption(e, 'Deposited card');
      if (!e.group) return option;
      const set = deposit.filter((x) => x.group === e.group);
      return {
        ...option,
        amountLabel: 'Bonus used',
        shared: set.map((x) => ({ amount: x.id, name: x.name, attrs: x.attrs ?? [] })),
        resolve: (cardId) => (set.find((x) => x.id === cardId) ?? e).attrs ?? [],
      };
    });
  }
}
