import SidebarLogo from "./SidebarLogo";
import SidebarNav from "./SidebarNav";
import SidebarUser from "./SidebarUser";

const Sidebar = ({ showTravel = false, showJudging = false }: { showTravel?: boolean; showJudging?: boolean }) => {
  return (
    <aside className="beaver-shell fixed inset-y-0 z-30 flex w-[220px] flex-col px-4 pt-7 pb-5 max-lg:hidden">
      <SidebarLogo className="px-1" />
      <div className="mt-6 flex-1 overflow-y-auto [scrollbar-width:thin]">
        <SidebarNav showTravel={showTravel} showJudging={showJudging} />
      </div>
      <SidebarUser />
    </aside>
  );
};

export default Sidebar;
