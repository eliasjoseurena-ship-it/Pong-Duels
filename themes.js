/* The color themes in the TV's catalog: the walls, the lights and the pillows in the stands, nothing else. To add one, copy a line and give it a new id: friends' phones find it by that id.
   wall: paint. light: ceiling lights. sky and ground: the soft light all around. lamp and shade: the standing lamp. bulb: string lights, glows and pillows. lit: the lamps in the ceiling */
const THEMES = [
  { id: 'cozy', name: 'Cozy', wall: '#bab7b2', light: '#ffb84d', sky: '#ffdcae', ground: '#b98a5c', lamp: '#ffa83c', shade: '#ffc66b', bulb: '#ffc861', lit: '#ffe0a0' },
  { id: 'red', name: 'Red', wall: '#c23a3a', light: '#ff8f7a', sky: '#ffc2b5', ground: '#a8605a', lamp: '#ff4a3c', shade: '#ff7a66', bulb: '#ff4a3c', lit: '#ffc4b8' },
  { id: 'orange', name: 'Orange', wall: '#e07a2c', light: '#ffa552', sky: '#ffd3a0', ground: '#b87a48', lamp: '#ff7a1f', shade: '#ffa24d', bulb: '#ff8a24', lit: '#ffd8b0' },
  { id: 'green', name: 'Green', wall: '#3f9a56', light: '#a6f0a0', sky: '#d2f5c4', ground: '#6f9a68', lamp: '#4be36a', shade: '#8df09a', bulb: '#4be36a', lit: '#d4ffd0' },
  { id: 'blue', name: 'Blue', wall: '#3570c4', light: '#92bcff', sky: '#c2d8ff', ground: '#6880b0', lamp: '#3f8cff', shade: '#82b4ff', bulb: '#4a94ff', lit: '#cfe2ff' },
  { id: 'purple', name: 'Purple', wall: '#7d48c0', light: '#c79bff', sky: '#dfc8ff', ground: '#8668aa', lamp: '#a04dff', shade: '#c48fff', bulb: '#a558ff', lit: '#e6d2ff' },
  { id: 'pink', name: 'Pink', wall: '#e070a8', light: '#ffa0cf', sky: '#ffd0e6', ground: '#b87898', lamp: '#ff4fa6', shade: '#ff92c8', bulb: '#ff5cae', lit: '#ffd6ea' },
  { id: 'ice', name: 'Ice', wall: '#a8dbe6', light: '#c6f3ff', sky: '#e2f8ff', ground: '#93b0ba', lamp: '#6fe4ff', shade: '#b4f1ff', bulb: '#7fe8ff', lit: '#eefcff' }
].map(t => ({ ...t, dots: [t.wall, t.bulb] }));       // the two colors on its card
