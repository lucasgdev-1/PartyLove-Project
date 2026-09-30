import { Routes, Route } from 'react-router-dom'
import Landing from './screens/Landing'
import CreateRoom from './screens/CreateRoom'
import JoinRoom from './screens/JoinRoom'
import RoomScreen from './screens/RoomScreen'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/create" element={<CreateRoom />} />
      <Route path="/join" element={<JoinRoom />} />
      <Route path="/room/:code" element={<RoomScreen />} />
      <Route path="*" element={<Landing />} />
    </Routes>
  )
}