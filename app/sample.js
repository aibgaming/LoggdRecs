// Made-up ratings for an invented person. They are NOT the app owner's ratings.
globalThis.LR_SAMPLE = {format:"loggdrecs-ratings",version:1,items:[
["Arrival","movie",2016,4.5,5,"completed","2025-11-02"],["Parasite","movie",2019,4,5,"completed","2024-06-14"],
["Eternal Sunshine of the Spotless Mind","movie",2004,5,5,"completed","2023-02-11"],["Mad Max: Fury Road","movie",2015,2.5,5,"completed","2024-08-20"],
["Heat","movie",1995,3,5,"completed","2022-05-01"],
["Severance","show",2022,9,10,"completed","2025-04-10"],["The Leftovers","show",2014,10,10,"completed","2024-01-19"],
["Breaking Bad","show",2008,7,10,"completed","2021-09-09"],["Game of Thrones","show",2011,5,10,"completed","2019-05-20"],
["Ted Lasso","show",2020,null,10,"dropped","2023-03-15"],
["Cowboy Bebop","anime",1998,9,10,"completed","2025-01-05"],["Neon Genesis Evangelion","anime",1995,9,10,"completed","2024-11-30"],
["Attack on Titan","anime",2013,5,10,"completed","2023-11-06"],["Haikyu!!","anime",2014,4,10,"dropped","2022-07-07"],
["Never Let Me Go","book",2005,9,10,"completed","2025-08-17"],["Piranesi","book",2020,10,10,"completed","2025-10-01"],
["A Game of Thrones","book",1996,5,10,"completed","2018-12-02"],
["Outer Wilds","game",2019,5,5,"completed","2025-06-22"],["Disco Elysium","game",2019,5,5,"completed","2024-04-04"],
["Rocket League","game",2015,1.5,5,"dropped","2020-02-02"],["Elden Ring","game",2022,3,5,"paused","2024-09-12"]
].map(([title,medium,year,rating,max,status,date])=>({title,medium,year,rating,rating_min:max===5?0.5:1,rating_max:max,status,date,source:"sample",external_ids:{}}))};
