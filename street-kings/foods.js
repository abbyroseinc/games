/* Street Kings food list: typical calories per serving.
   Figures are averages from USDA FoodData Central portions and published calorie charts
   (home-style portions; restaurant plates are often bigger). [name, serving, kcal] */
window.FOODS = {
  Indian: [
    ['Roti / chapati', '1 medium', 120], ['Naan', '1 piece', 262], ['Butter naan', '1 piece', 320], ['Garlic naan', '1 piece', 300],
    ['Plain paratha', '1 piece', 228], ['Aloo paratha', '1 piece', 290], ['Puri', '1 piece', 147], ['Bhatura', '1 piece', 300],
    ['Plain rice', '1 cup', 205], ['Jeera rice', '1 cup', 250], ['Curd rice', '1 cup', 280], ['Lemon rice', '1 cup', 260],
    ['Chicken biryani', '1 plate (2 cups)', 500], ['Mutton biryani', '1 plate (2 cups)', 600], ['Veg biryani', '1 plate (2 cups)', 400], ['Egg biryani', '1 plate (2 cups)', 480],
    ['Dal tadka', '1 cup', 200], ['Dal makhani', '1 cup', 330], ['Sambar', '1 cup', 140], ['Rasam', '1 cup', 70],
    ['Chana masala', '1 cup', 270], ['Rajma', '1 cup', 240], ['Kadhi', '1 cup', 180],
    ['Palak paneer', '1 cup', 300], ['Paneer butter masala', '1 cup', 400], ['Matar paneer', '1 cup', 300], ['Paneer tikka', '6 pieces', 220], ['Paneer bhurji', '1 cup', 350],
    ['Butter chicken', '1 cup', 440], ['Chicken tikka masala', '1 cup', 400], ['Chicken curry', '1 cup', 257], ['Chicken tikka', '6 pieces', 270],
    ['Tandoori chicken', '2 pieces', 264], ['Chicken 65', '1 cup', 350], ['Mutton curry', '1 cup', 350], ['Fish curry', '1 cup', 250], ['Egg curry', '2 eggs', 300],
    ['Aloo gobi', '1 cup', 206], ['Bhindi masala', '1 cup', 180], ['Mixed veg curry', '1 cup', 200], ['Baingan bharta', '1 cup', 160], ['Aloo sabzi', '1 cup', 220],
    ['Plain dosa', '1 medium', 168], ['Masala dosa', '1 medium', 491], ['Idli', '2 pieces', 98], ['Medu vada', '1 piece', 80],
    ['Uttapam', '1 medium', 210], ['Upma', '1 cup', 150], ['Poha', '1 cup', 180], ['Pongal', '1 cup', 280], ['Coconut chutney', '2 tbsp', 70],
    ['Samosa', '1 piece', 250], ['Pakora', '5 pieces', 200], ['Pani puri', '6 pieces', 200], ['Bhel puri', '1 cup', 220],
    ['Pav bhaji', '1 plate (2 pav)', 400], ['Vada pav', '1 piece', 290], ['Chole bhature', '1 plate', 650], ['Kathi roll', '1 roll', 350], ['Dhokla', '4 pieces', 160],
    ['Raita', '1 cup', 100], ['Papad', '1 piece', 55], ['Pickle', '1 tbsp', 40],
    ['Gulab jamun', '2 pieces', 280], ['Rasgulla', '2 pieces', 250], ['Jalebi', '2 pieces', 300], ['Kheer', '1 cup', 280], ['Ladoo', '1 piece', 180], ['Halwa', '1/2 cup', 300],
    ['Masala chai', '1 cup', 100], ['Filter coffee', '1 cup', 110], ['Mango lassi', '1 glass', 260], ['Sweet lassi', '1 glass', 220], ['Buttermilk', '1 glass', 60]
  ],
  Mexican: [
    ['Chicken taco', '1 taco', 220], ['Beef taco', '1 taco', 261], ['Fish taco', '1 taco', 275], ['Al pastor taco', '1 taco', 230],
    ['Chicken burrito', '1 burrito', 600], ['Steak burrito', '1 burrito', 700], ['Bean & cheese burrito', '1 burrito', 500], ['Veggie burrito', '1 burrito', 500],
    ['Chicken burrito bowl', '1 bowl', 650], ['Cheese quesadilla', '1 quesadilla', 380], ['Chicken quesadilla', '1 quesadilla', 600],
    ['Cheese enchilada', '1 enchilada', 248], ['Chicken enchilada', '1 enchilada', 267], ['Beef enchilada', '1 enchilada', 286],
    ['Chicken fajitas', '1 plate', 550], ['Chimichanga', '1 piece', 675], ['Tamale', '1 tamale', 244], ['Tostada', '1 tostada', 250], ['Chile relleno', '1 chile', 326],
    ['Nachos', '1 order', 660], ['Tortilla chips', '1 cup', 142], ['Salsa', '2 tbsp', 10], ['Guacamole', '2 oz', 100], ['Queso dip', '1/4 cup', 110], ['Sour cream', '2 tbsp', 60],
    ['Refried beans', '1/2 cup', 150], ['Black beans', '1/2 cup', 115], ['Mexican rice', '1 cup', 200], ['Elote (street corn)', '1 ear', 220],
    ['Pozole', '1 cup', 105], ['Ceviche', '1/2 cup', 79], ['Churro', '1 churro', 200], ['Horchata', '1 glass', 250]
  ],
  American: [
    ['Cheeseburger', '1 burger', 300], ['Double burger', '1 burger', 550], ['French fries', 'medium', 365], ['Hot dog', '1 hot dog', 290],
    ['Cheese pizza', '1 slice', 285], ['Pepperoni pizza', '1 slice', 310], ['Fried chicken', '1 piece', 320], ['Chicken nuggets', '6 pieces', 270],
    ['Chicken sandwich', '1 sandwich', 450], ['Sub sandwich', '6 inch', 400], ['BLT sandwich', '1 sandwich', 350], ['Mac and cheese', '1 cup', 380],
    ['Caesar salad', '1 bowl', 350], ['Garden salad', '1 bowl', 120], ['Grilled chicken breast', '1 breast', 280], ['Steak', '8 oz', 600],
    ['Buffalo wings', '6 wings', 480], ['Pancakes', '3 pancakes', 350], ['Waffle', '1 waffle', 220], ['Bagel with cream cheese', '1 bagel', 360],
    ['Donut', '1 donut', 250], ['Muffin', '1 muffin', 400], ['Ice cream', '1 cup', 270], ['Chocolate chip cookie', '1 large', 220]
  ],
  Italian: [
    ['Spaghetti marinara', '1.5 cups', 330], ['Spaghetti & meatballs', '1.5 cups', 550], ['Fettuccine alfredo', '1.5 cups', 650], ['Penne arrabbiata', '1.5 cups', 380],
    ['Lasagna', '1 piece', 400], ['Mushroom risotto', '1 cup', 350], ['Margherita pizza', '1 slice', 250], ['Garlic bread', '1 slice', 150],
    ['Bruschetta', '2 pieces', 180], ['Minestrone soup', '1 cup', 130], ['Tiramisu', '1 piece', 450], ['Gelato', '1 scoop', 160]
  ],
  Chinese: [
    ['Veg fried rice', '1 cup', 240], ['Chicken fried rice', '1 cup', 300], ['Chow mein', '1 cup', 250], ['Hakka noodles', '1 plate', 400],
    ['Gobi manchurian', '1 cup', 300], ['Chilli chicken', '1 cup', 380], ['Chilli paneer', '1 cup', 400], ['Kung pao chicken', '1 cup', 430], ['Orange chicken', '1 cup', 490],
    ['Sweet and sour chicken', '1 cup', 450], ['Spring roll', '1 roll', 100], ['Momos / dumplings', '6 pieces', 260], ['Hot and sour soup', '1 cup', 90], ['Manchow soup', '1 cup', 110]
  ],
  'Breakfast & basics': [
    ['Boiled egg', '1 egg', 78], ['Omelette', '2 eggs', 190], ['Scrambled eggs', '2 eggs', 200], ['Toast with butter', '1 slice', 120], ['Oatmeal', '1 cup', 160],
    ['Cereal with milk', '1 bowl', 220], ['Greek yogurt', '1 cup', 150], ['Milk', '1 cup', 150], ['Peanut butter', '1 tbsp', 95], ['Almonds', '1 handful (28 g)', 165],
    ['Banana', '1 medium', 105], ['Apple', '1 medium', 95], ['Orange', '1 medium', 62], ['Mango', '1 whole', 200], ['Grapes', '1 cup', 104], ['Watermelon', '1 cup', 46], ['Papaya', '1 cup', 62],
    ['Protein shake', '1 scoop', 120], ['Protein bar', '1 bar', 200]
  ],
  Drinks: [
    ['Black coffee', '1 cup', 2], ['Latte', '12 oz', 190], ['Cappuccino', '12 oz', 120], ['Cola', '1 can', 140], ['Diet cola', '1 can', 0],
    ['Orange juice', '1 cup', 110], ['Beer', '12 oz', 150], ['Red wine', '1 glass', 125], ['Smoothie', '16 oz', 300], ['Energy drink', '1 can', 110], ['Coconut water', '1 cup', 45]
  ]
};
