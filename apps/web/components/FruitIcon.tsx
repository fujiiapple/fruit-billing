import type { Fruit } from './types';
import Icon from './Icon';
const symbols: Record<string,string> = {
  apple:'🍎', banana:'🍌', orange:'🍊', watermelon:'🍉', cherry:'🍒', mango:'🥭',
  kiwi:'🥝', grapes:'🍇', pineapple:'🍍', pear:'🍐', peach:'🍑', strawberry:'🍓',
  lemon:'🍋', coconut:'🥥', avocado:'🥑', papaya:'🍈', blueberry:'🫐'
};
export default function FruitIcon({ fruit,name }: { fruit:Fruit; name?:string }) {
  const symbol=symbols[(name || fruit.categoryName || fruit.name).toLowerCase()];
  return <span className="fruit-icon" aria-hidden="true">{fruit.photo
    ? <img src={fruit.photo} alt=""/>
    : symbol || <Icon name="fruit" size={20}/>}</span>;
}
